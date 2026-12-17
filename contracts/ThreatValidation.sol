// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IThreatRegistry {
    struct Report {
        uint256 id;
        bytes32 urlHash;
        string normalizedUrl;
        address reporter;
        uint256 createdAt;
        uint8 status;
    }

    function getReport(uint256 reportId) external view returns (Report memory);

    function updateStatusFromValidation(
        uint256 reportId,
        uint8 newStatus,
        address validator
    ) external;
}

contract ThreatValidation {
    uint256 public constant DEFAULT_THRESHOLD = 3;
    uint256 public constant MINIMUM_THRESHOLD = 2;
    uint8 private constant REPORTED = 1;
    uint8 private constant UNDER_REVIEW = 2;
    uint8 private constant CONFIRMED_PHISHING = 3;

    IThreatRegistry public immutable registry;
    address public immutable admin;
    uint256 public confirmationThreshold = DEFAULT_THRESHOLD;

    mapping(address => bool) public authorizedValidators;
    mapping(uint256 => uint256) public confirmationCount;
    mapping(uint256 => mapping(address => bool)) public hasConfirmed;

    event ValidatorAdded(address indexed validator, address indexed addedBy);
    event ValidatorRemoved(address indexed validator, address indexed removedBy);
    event ConfirmationThresholdChanged(uint256 oldThreshold, uint256 newThreshold);
    event ReportConfirmed(
        uint256 indexed reportId,
        address indexed validator,
        uint256 confirmationCount,
        uint256 threshold
    );

    modifier onlyAdmin() {
        require(msg.sender == admin, "Not admin");
        _;
    }

    modifier onlyValidator() {
        require(authorizedValidators[msg.sender], "Not an authorized validator");
        _;
    }

    constructor(address registryAddress) {
        require(registryAddress.code.length > 0, "Invalid registry");
        registry = IThreatRegistry(registryAddress);
        admin = msg.sender;
    }

    function addValidator(address validator) external onlyAdmin {
        require(validator != address(0), "Invalid validator");
        require(!authorizedValidators[validator], "Already a validator");
        authorizedValidators[validator] = true;
        emit ValidatorAdded(validator, msg.sender);
    }

    function removeValidator(address validator) external onlyAdmin {
        require(authorizedValidators[validator], "Not a validator");
        authorizedValidators[validator] = false;
        emit ValidatorRemoved(validator, msg.sender);
    }

    function setConfirmationThreshold(uint256 newThreshold) external onlyAdmin {
        require(newThreshold >= MINIMUM_THRESHOLD, "Threshold must be at least 2");
        uint256 oldThreshold = confirmationThreshold;
        confirmationThreshold = newThreshold;
        emit ConfirmationThresholdChanged(oldThreshold, newThreshold);
    }

    function confirmReport(uint256 reportId) external onlyValidator {
        IThreatRegistry.Report memory report = registry.getReport(reportId);
        require(
            report.status == REPORTED || report.status == UNDER_REVIEW,
            "Report is not open for confirmation"
        );
        require(report.reporter != msg.sender, "Reporter cannot validate own report");
        require(!hasConfirmed[reportId][msg.sender], "Already confirmed this report");

        hasConfirmed[reportId][msg.sender] = true;
        uint256 confirmations = ++confirmationCount[reportId];

        if (report.status == REPORTED) {
            registry.updateStatusFromValidation(reportId, UNDER_REVIEW, msg.sender);
        }
        if (confirmations >= confirmationThreshold) {
            registry.updateStatusFromValidation(
                reportId,
                CONFIRMED_PHISHING,
                msg.sender
            );
        }

        emit ReportConfirmed(
            reportId,
            msg.sender,
            confirmations,
            confirmationThreshold
        );
    }
}
