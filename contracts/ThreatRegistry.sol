// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract ThreatRegistry {
    enum Status {
        None,
        Reported,
        UnderReview,
        ConfirmedPhishing
    }

    struct Report {
        uint256 id;
        bytes32 urlHash;
        string normalizedUrl;
        address reporter;
        uint256 createdAt;
        Status status;
    }

    struct StatusChange {
        Status oldStatus;
        Status newStatus;
        address changedBy;
        uint256 changedAt;
    }

    struct UrlParts {
        bytes raw;
        uint256 start;
        uint256 end;
        bool isHttp;
        uint256 authorityStart;
        uint256 authorityEnd;
        uint256 hostEnd;
        uint256 portSeparator;
        uint256 portValue;
        uint256 suffixEnd;
        bool hasPort;
        bool isDefaultPort;
        bool addRootPath;
    }

    address public immutable owner;
    address public validationContract;
    uint256 public reportCount;

    mapping(uint256 => Report) private reports;
    mapping(bytes32 => uint256) public reportIdByUrlHash;
    mapping(uint256 => StatusChange[]) private statusHistory;

    event ValidationContractLinked(address indexed validationContract);
    event ReportSubmitted(
        uint256 indexed reportId,
        bytes32 indexed urlHash,
        address indexed reporter,
        string normalizedUrl
    );
    event StatusChanged(
        uint256 indexed reportId,
        Status oldStatus,
        Status newStatus,
        address indexed changedBy,
        uint256 changedAt
    );

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    modifier onlyValidationContract() {
        require(msg.sender == validationContract, "Only validation contract");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    function setValidationContract(address validationAddress) external onlyOwner {
        require(validationContract == address(0), "Validation contract already linked");
        require(validationAddress != address(0), "Invalid validation contract");
        require(validationAddress.code.length > 0, "Validation contract must be deployed");
        validationContract = validationAddress;
        emit ValidationContractLinked(validationAddress);
    }

    function reportUrl(string calldata url) external returns (uint256 reportId) {
        string memory normalizedUrl = normalizeUrl(url);
        bytes32 urlHash = keccak256(bytes(normalizedUrl));
        require(reportIdByUrlHash[urlHash] == 0, "URL already reported");

        reportId = ++reportCount;
        reportIdByUrlHash[urlHash] = reportId;
        reports[reportId] = Report({
            id: reportId,
            urlHash: urlHash,
            normalizedUrl: normalizedUrl,
            reporter: msg.sender,
            createdAt: block.timestamp,
            status: Status.Reported
        });

        _recordStatusChange(reportId, Status.None, Status.Reported, msg.sender);
        emit ReportSubmitted(reportId, urlHash, msg.sender, normalizedUrl);
    }

    function updateStatusFromValidation(
        uint256 reportId,
        uint8 newStatusValue,
        address validator
    ) external onlyValidationContract {
        require(reportId > 0 && reportId <= reportCount, "Invalid report ID");
        require(validator != address(0), "Invalid validator");
        require(
            newStatusValue == uint8(Status.UnderReview)
                || newStatusValue == uint8(Status.ConfirmedPhishing),
            "Invalid status"
        );

        Report storage report = reports[reportId];
        Status newStatus = Status(newStatusValue);
        bool validTransition = (
            report.status == Status.Reported && newStatus == Status.UnderReview
        ) || (
            report.status == Status.UnderReview && newStatus == Status.ConfirmedPhishing
        );
        require(validTransition, "Invalid status transition");

        Status oldStatus = report.status;
        report.status = newStatus;
        _recordStatusChange(reportId, oldStatus, newStatus, validator);
    }

    function getReport(uint256 reportId) external view returns (Report memory) {
        require(reportId > 0 && reportId <= reportCount, "Invalid report ID");
        return reports[reportId];
    }

    function getStatusHistory(uint256 reportId)
        external
        view
        returns (StatusChange[] memory)
    {
        require(reportId > 0 && reportId <= reportCount, "Invalid report ID");
        return statusHistory[reportId];
    }

    /**
     * @notice Canonicalizes a URL before it is hashed or stored.
     * @dev Trims ASCII whitespace, accepts only HTTP(S), lowercases scheme and
     * host, removes the matching default port and fragment, and adds "/" when
     * the path is empty. Path and query are otherwise preserved exactly.
     */
    function normalizeUrl(string calldata url) public pure returns (string memory) {
        return string(_buildNormalized(_parseUrl(url)));
    }

    function _parseUrl(string calldata url) private pure returns (UrlParts memory parts) {
        parts.raw = bytes(url);
        parts.end = parts.raw.length;
        while (parts.start < parts.end && _isWhitespace(uint8(parts.raw[parts.start]))) {
            parts.start++;
        }
        while (parts.end > parts.start && _isWhitespace(uint8(parts.raw[parts.end - 1]))) {
            parts.end--;
        }
        require(parts.start < parts.end, "Invalid URL");

        parts.isHttp = _startsWithIgnoreCase(parts.raw, parts.start, bytes("http://"));
        bool isHttps = _startsWithIgnoreCase(parts.raw, parts.start, bytes("https://"));
        require(parts.isHttp || isHttps, "URL must use HTTP or HTTPS");
        parts.authorityStart = parts.start + (parts.isHttp ? 7 : 8);
        parts.portSeparator = type(uint256).max;

        _parseAuthority(parts);
        _parsePort(parts);
        _validateHost(parts);
        _findSuffix(parts);
    }

    function _parseAuthority(UrlParts memory parts) private pure {
        parts.authorityEnd = parts.authorityStart;
        while (
            parts.authorityEnd < parts.end
                && parts.raw[parts.authorityEnd] != "/"
                && parts.raw[parts.authorityEnd] != "?"
                && parts.raw[parts.authorityEnd] != "#"
        ) {
            require(parts.raw[parts.authorityEnd] != "@", "URL credentials are not allowed");
            parts.authorityEnd++;
        }
        require(parts.authorityEnd > parts.authorityStart, "URL host is required");

        parts.hostEnd = parts.authorityEnd;
        if (parts.raw[parts.authorityStart] == "[") {
            uint256 closingBracket = parts.authorityStart + 1;
            while (
                closingBracket < parts.authorityEnd
                    && parts.raw[closingBracket] != "]"
            ) {
                closingBracket++;
            }
            require(
                closingBracket < parts.authorityEnd
                    && closingBracket > parts.authorityStart + 1,
                "Invalid IPv6 host"
            );
            parts.hostEnd = closingBracket + 1;
            if (parts.hostEnd < parts.authorityEnd) {
                require(parts.raw[parts.hostEnd] == ":", "Invalid URL authority");
                parts.portSeparator = parts.hostEnd;
            }
        } else {
            for (uint256 i = parts.authorityStart; i < parts.authorityEnd; i++) {
                if (parts.raw[i] == ":") {
                    require(
                        parts.portSeparator == type(uint256).max,
                        "IPv6 host must be bracketed"
                    );
                    parts.portSeparator = i;
                }
            }
            if (parts.portSeparator != type(uint256).max) {
                parts.hostEnd = parts.portSeparator;
            }
        }
        require(parts.hostEnd > parts.authorityStart, "URL host is required");
        parts.hasPort = parts.portSeparator != type(uint256).max;
    }

    function _parsePort(UrlParts memory parts) private pure {
        if (!parts.hasPort) {
            return;
        }
        require(parts.portSeparator + 1 < parts.authorityEnd, "Invalid URL port");
        for (uint256 i = parts.portSeparator + 1; i < parts.authorityEnd; i++) {
            uint8 digit = uint8(parts.raw[i]);
            require(digit >= 48 && digit <= 57, "Invalid URL port");
            parts.portValue = parts.portValue * 10 + (digit - 48);
            require(parts.portValue <= 65535, "Invalid URL port");
        }
        parts.isDefaultPort = (parts.isHttp && parts.portValue == 80)
            || (!parts.isHttp && parts.portValue == 443);
    }

    function _validateHost(UrlParts memory parts) private pure {
        for (uint256 i = parts.authorityStart; i < parts.hostEnd; i++) {
            uint8 character = uint8(parts.raw[i]);
            require(character > 32 && character < 127, "URL host must be ASCII");
        }
    }

    function _findSuffix(UrlParts memory parts) private pure {
        parts.suffixEnd = parts.end;
        for (uint256 i = parts.authorityEnd; i < parts.end; i++) {
            if (parts.raw[i] == "#") {
                parts.suffixEnd = i;
                break;
            }
        }
        parts.addRootPath = parts.authorityEnd == parts.suffixEnd
            || parts.raw[parts.authorityEnd] == "?";
    }

    function _buildNormalized(UrlParts memory parts)
        private
        pure
        returns (bytes memory normalized)
    {
        bytes memory schemePrefix = parts.isHttp ? bytes("http://") : bytes("https://");
        uint256 portLength = parts.hasPort && !parts.isDefaultPort
            ? parts.authorityEnd - parts.portSeparator
            : 0;
        uint256 suffixLength = parts.suffixEnd - parts.authorityEnd;
        normalized = new bytes(
            schemePrefix.length + parts.hostEnd - parts.authorityStart + portLength
                + (parts.addRootPath ? 1 : 0) + suffixLength
        );

        uint256 outputIndex;
        for (uint256 i = 0; i < schemePrefix.length; i++) {
            normalized[outputIndex++] = schemePrefix[i];
        }
        for (uint256 i = parts.authorityStart; i < parts.hostEnd; i++) {
            normalized[outputIndex++] = bytes1(_toLowerAscii(uint8(parts.raw[i])));
        }
        if (portLength > 0) {
            for (uint256 i = parts.portSeparator; i < parts.authorityEnd; i++) {
                normalized[outputIndex++] = parts.raw[i];
            }
        }
        if (parts.addRootPath) {
            normalized[outputIndex++] = "/";
        }
        for (uint256 i = parts.authorityEnd; i < parts.suffixEnd; i++) {
            normalized[outputIndex++] = parts.raw[i];
        }
    }

    function _recordStatusChange(
        uint256 reportId,
        Status oldStatus,
        Status newStatus,
        address changedBy
    ) private {
        uint256 changedAt = block.timestamp;
        statusHistory[reportId].push(
            StatusChange({
                oldStatus: oldStatus,
                newStatus: newStatus,
                changedBy: changedBy,
                changedAt: changedAt
            })
        );
        emit StatusChanged(reportId, oldStatus, newStatus, changedBy, changedAt);
    }

    function _startsWithIgnoreCase(
        bytes memory value,
        uint256 start,
        bytes memory expected
    ) private pure returns (bool) {
        if (start + expected.length > value.length) {
            return false;
        }
        for (uint256 i = 0; i < expected.length; i++) {
            if (_toLowerAscii(uint8(value[start + i])) != uint8(expected[i])) {
                return false;
            }
        }
        return true;
    }

    function _toLowerAscii(uint8 character) private pure returns (uint8) {
        if (character >= 65 && character <= 90) {
            return character + 32;
        }
        return character;
    }

    function _isWhitespace(uint8 character) private pure returns (bool) {
        return character == 32 || (character >= 9 && character <= 13);
    }
}
