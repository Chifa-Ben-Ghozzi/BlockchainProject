import argparse
import os
import pathlib
import string
import sys
from datetime import datetime, timezone

from dotenv import load_dotenv
from web3 import Account, Web3


BASE = pathlib.Path(__file__).resolve().parent
load_dotenv(BASE / ".env")

STATUS_NAMES = {
    1: "Reported",
    2: "UnderReview",
    3: "ConfirmedPhishing",
}

REGISTRY_ABI = [
    {
        "inputs": [{"internalType": "string", "name": "url", "type": "string"}],
        "name": "reportUrl",
        "outputs": [{"internalType": "uint256", "name": "reportId", "type": "uint256"}],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [],
        "name": "reportCount",
        "outputs": [{"internalType": "uint256", "name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "bytes32", "name": "urlHash", "type": "bytes32"}],
        "name": "reportIdByUrlHash",
        "outputs": [{"internalType": "uint256", "name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "uint256", "name": "reportId", "type": "uint256"}],
        "name": "getReport",
        "outputs": [
            {
                "components": [
                    {"internalType": "uint256", "name": "id", "type": "uint256"},
                    {"internalType": "bytes32", "name": "urlHash", "type": "bytes32"},
                    {"internalType": "string", "name": "normalizedUrl", "type": "string"},
                    {"internalType": "address", "name": "reporter", "type": "address"},
                    {"internalType": "uint256", "name": "createdAt", "type": "uint256"},
                    {"internalType": "enum ThreatRegistry.Status", "name": "status", "type": "uint8"},
                ],
                "internalType": "struct ThreatRegistry.Report",
                "name": "",
                "type": "tuple",
            }
        ],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "uint256", "name": "reportId", "type": "uint256"}],
        "name": "getStatusHistory",
        "outputs": [
            {
                "components": [
                    {"internalType": "enum ThreatRegistry.Status", "name": "oldStatus", "type": "uint8"},
                    {"internalType": "enum ThreatRegistry.Status", "name": "newStatus", "type": "uint8"},
                    {"internalType": "address", "name": "changedBy", "type": "address"},
                    {"internalType": "uint256", "name": "changedAt", "type": "uint256"},
                ],
                "internalType": "struct ThreatRegistry.StatusChange[]",
                "name": "",
                "type": "tuple[]",
            }
        ],
        "stateMutability": "view",
        "type": "function",
    },
]

VALIDATION_ABI = [
    {
        "inputs": [{"internalType": "uint256", "name": "reportId", "type": "uint256"}],
        "name": "confirmReport",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "uint256", "name": "reportId", "type": "uint256"}],
        "name": "confirmationCount",
        "outputs": [{"internalType": "uint256", "name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [],
        "name": "confirmationThreshold",
        "outputs": [{"internalType": "uint256", "name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "address", "name": "validator", "type": "address"}],
        "name": "addValidator",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "address", "name": "validator", "type": "address"}],
        "name": "removeValidator",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "uint256", "name": "newThreshold", "type": "uint256"}],
        "name": "setConfirmationThreshold",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    },
]


def normalize_url(url):
    """Apply the same canonicalization rules as ThreatRegistry.normalizeUrl."""
    if not isinstance(url, str):
        raise ValueError("URL must be text.")

    url = url.strip(" \t\n\r\v\f")
    scheme, separator, remainder = url.partition("://")
    scheme = scheme.lower()
    if not separator or scheme not in ("http", "https"):
        raise ValueError("URL must be an absolute HTTP or HTTPS URL.")

    authority_end = len(remainder)
    for delimiter in ("/", "?", "#"):
        index = remainder.find(delimiter)
        if index != -1 and index < authority_end:
            authority_end = index
    authority = remainder[:authority_end]
    suffix = remainder[authority_end:].split("#", 1)[0]

    if not authority or "@" in authority:
        raise ValueError("URL must have a host and must not contain credentials.")

    port_text = ""
    if authority.startswith("["):
        closing_bracket = authority.find("]")
        if closing_bracket == -1:
            raise ValueError("Invalid IPv6 host.")
        host = authority[:closing_bracket + 1]
        tail = authority[closing_bracket + 1:]
        if tail:
            if not tail.startswith(":"):
                raise ValueError("Invalid URL authority.")
            port_text = tail[1:]
    else:
        if authority.count(":") > 1:
            raise ValueError("IPv6 hosts must be enclosed in brackets.")
        if ":" in authority:
            host, port_text = authority.rsplit(":", 1)
        else:
            host = authority

    if not host:
        raise ValueError("URL host is required.")
    try:
        host.encode("ascii")
    except UnicodeEncodeError as error:
        raise ValueError("URL host must be ASCII; use an IDNA hostname.") from error
    if any(ord(character) <= 32 or ord(character) >= 127 for character in host):
        raise ValueError("URL host contains invalid characters.")

    normalized_port = ""
    if authority.endswith(":") or port_text:
        if not port_text or any(character not in string.digits for character in port_text):
            raise ValueError("Invalid URL port.")
        port_value = int(port_text)
        if port_value > 65535:
            raise ValueError("Invalid URL port.")
        default_port = (scheme == "http" and port_value == 80) or (
            scheme == "https" and port_value == 443
        )
        if not default_port:
            normalized_port = ":" + port_text

    if not suffix or suffix.startswith("?"):
        suffix = "/" + suffix
    elif not suffix.startswith("/"):
        raise ValueError("Invalid URL path.")

    return f"{scheme}://{host.lower()}{normalized_port}{suffix}"


def _environment_setting(name):
    return os.getenv(name, "").strip().strip('"').strip("'")


def _connect():
    rpc_url = _environment_setting("SEPOLIA_RPC_URL")
    if not rpc_url:
        raise RuntimeError("SEPOLIA_RPC_URL is missing from the project .env.")
    web3 = Web3(Web3.HTTPProvider(rpc_url, request_kwargs={"timeout": 20}))
    if not web3.is_connected():
        raise ConnectionError("Could not connect to the configured Sepolia RPC.")
    if web3.eth.chain_id != 11155111:
        raise RuntimeError("The configured RPC is not connected to Sepolia.")

    registry_address = _environment_setting("THREAT_REGISTRY_ADDRESS")
    if not Web3.is_address(registry_address):
        raise RuntimeError(
            "THREAT_REGISTRY_ADDRESS must be a valid contract address in the project .env."
        )
    registry = web3.eth.contract(
        address=Web3.to_checksum_address(registry_address),
        abi=REGISTRY_ABI,
    )
    return web3, registry


def _signer(web3):
    private_key = _environment_setting("PRIVATE_KEY")
    if not private_key:
        raise RuntimeError("PRIVATE_KEY is missing from the project .env.")
    return Account.from_key(private_key)


def _send_transaction(web3, account, function):
    transaction = function.build_transaction(
        {
            "from": account.address,
            "nonce": web3.eth.get_transaction_count(account.address),
            "chainId": web3.eth.chain_id,
            "gasPrice": web3.eth.gas_price,
        }
    )
    signed = account.sign_transaction(transaction)
    transaction_hash = web3.eth.send_raw_transaction(signed.raw_transaction)
    receipt = web3.eth.wait_for_transaction_receipt(transaction_hash, timeout=180)
    if receipt.status != 1:
        raise RuntimeError(f"Transaction failed: 0x{transaction_hash.hex()}")
    return receipt


def _format_timestamp(timestamp):
    return datetime.fromtimestamp(int(timestamp), timezone.utc).isoformat()


def report_url(url):
    normalized_url = normalize_url(url)
    web3, registry = _connect()
    account = _signer(web3)
    receipt = _send_transaction(
        web3,
        account,
        registry.functions.reportUrl(normalized_url),
    )
    url_hash = Web3.keccak(text=normalized_url)
    report_id = registry.functions.reportIdByUrlHash(url_hash).call()
    print(f"Report #{report_id} recorded with status Reported.")
    print(f"Normalized URL: {normalized_url}")
    print(f"Transaction: 0x{receipt.transactionHash.hex()}")


def _read_report(registry, report_id):
    report = registry.functions.getReport(report_id).call()
    return {
        "id": int(report[0]),
        "hash": "0x" + bytes(report[1]).hex(),
        "url": report[2],
        "reporter": report[3],
        "created_at": int(report[4]),
        "status": int(report[5]),
    }


def list_reports():
    _, registry = _connect()
    total = registry.functions.reportCount().call()
    if total == 0:
        print("No PhishGuard reports.")
        return
    for report_id in range(1, total + 1):
        report = _read_report(registry, report_id)
        print(
            f"#{report['id']}  {STATUS_NAMES[report['status']]}  "
            f"{report['url']}  reporter={report['reporter']}"
        )


def confirm_report(report_id):
    web3, registry = _connect()
    validation_address = _environment_setting("THREAT_VALIDATION_ADDRESS")
    if not Web3.is_address(validation_address):
        raise RuntimeError(
            "THREAT_VALIDATION_ADDRESS must be a valid contract address in the project .env."
        )
    validation = web3.eth.contract(
        address=Web3.to_checksum_address(validation_address),
        abi=VALIDATION_ABI,
    )
    account = _signer(web3)
    receipt = _send_transaction(
        web3,
        account,
        validation.functions.confirmReport(report_id),
    )
    report = _read_report(registry, report_id)
    count = validation.functions.confirmationCount(report_id).call()
    threshold = validation.functions.confirmationThreshold().call()
    print(
        f"Report #{report_id}: {STATUS_NAMES[report['status']]} "
        f"({count}/{threshold} confirmations)."
    )
    print(f"Transaction: 0x{receipt.transactionHash.hex()}")


def manage_validator(validator_address, add):
    web3, _ = _connect()
    validation_address = _environment_setting("THREAT_VALIDATION_ADDRESS")
    if not Web3.is_address(validation_address):
        raise RuntimeError(
            "THREAT_VALIDATION_ADDRESS must be a valid contract address in the project .env."
        )
    if not Web3.is_address(validator_address):
        raise ValueError("Validator must be a valid Ethereum address.")
    validation = web3.eth.contract(
        address=Web3.to_checksum_address(validation_address),
        abi=VALIDATION_ABI,
    )
    account = _signer(web3)
    method = (
        validation.functions.addValidator(validator_address)
        if add
        else validation.functions.removeValidator(validator_address)
    )
    receipt = _send_transaction(web3, account, method)
    action = "Added" if add else "Removed"
    print(f"{action} validator {Web3.to_checksum_address(validator_address)}.")
    print(f"Transaction: 0x{receipt.transactionHash.hex()}")


def set_threshold(threshold):
    if threshold < 2:
        raise ValueError("Confirmation threshold must be at least 2.")
    web3, _ = _connect()
    validation_address = _environment_setting("THREAT_VALIDATION_ADDRESS")
    if not Web3.is_address(validation_address):
        raise RuntimeError(
            "THREAT_VALIDATION_ADDRESS must be a valid contract address in the project .env."
        )
    validation = web3.eth.contract(
        address=Web3.to_checksum_address(validation_address),
        abi=VALIDATION_ABI,
    )
    account = _signer(web3)
    receipt = _send_transaction(
        web3,
        account,
        validation.functions.setConfirmationThreshold(threshold),
    )
    print(f"Confirmation threshold set to {threshold}.")
    print(f"Transaction: 0x{receipt.transactionHash.hex()}")


def check_url(url):
    normalized_url = normalize_url(url)
    _, registry = _connect()
    url_hash = Web3.keccak(text=normalized_url)
    report_id = registry.functions.reportIdByUrlHash(url_hash).call()
    if report_id == 0:
        print("No report exists for this URL.")
        return

    report = _read_report(registry, report_id)
    status = STATUS_NAMES[report["status"]]
    print(f"Report #{report_id}: {status} — {report['url']}")
    if report["status"] == 3:
        print("WARNING: This URL is confirmed phishing. Do not visit it.")
    elif report["status"] == 2:
        print("Caution: This report is under review; it is not confirmed.")
    else:
        print("This URL has been reported but is not confirmed phishing.")


def show_history(report_id):
    _, registry = _connect()
    report = _read_report(registry, report_id)
    history = registry.functions.getStatusHistory(report_id).call()
    print(f"Status history for report #{report_id} ({report['url']}):")
    for change in history:
        old_status = int(change[0])
        new_status = int(change[1])
        old_name = "None" if old_status == 0 else STATUS_NAMES[old_status]
        print(
            f"{old_name} -> {STATUS_NAMES[new_status]} "
            f"by {change[2]} at {_format_timestamp(change[3])}"
        )


def build_parser():
    parser = argparse.ArgumentParser(
        description="Report and validate phishing URLs with PhishGuard."
    )
    commands = parser.add_subparsers(dest="command", required=True)
    report_parser = commands.add_parser("report", help="Report a URL.")
    report_parser.add_argument("url")
    commands.add_parser("list", help="List all reports.")
    confirm_parser = commands.add_parser("confirm", help="Confirm a report as a validator.")
    confirm_parser.add_argument("report_id", type=int)
    check_parser = commands.add_parser("check", help="Check a URL's current report status.")
    check_parser.add_argument("url")
    history_parser = commands.add_parser("history", help="Show a report's status history.")
    history_parser.add_argument("report_id", type=int)
    add_validator_parser = commands.add_parser(
        "add-validator", help="Authorize a validator (admin only)."
    )
    add_validator_parser.add_argument("address")
    remove_validator_parser = commands.add_parser(
        "remove-validator", help="Remove a validator (admin only)."
    )
    remove_validator_parser.add_argument("address")
    threshold_parser = commands.add_parser(
        "set-threshold", help="Set the confirmation threshold (admin only; minimum 2)."
    )
    threshold_parser.add_argument("threshold", type=int)
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)
    try:
        if args.command == "report":
            report_url(args.url)
        elif args.command == "list":
            list_reports()
        elif args.command == "confirm":
            confirm_report(args.report_id)
        elif args.command == "check":
            check_url(args.url)
        elif args.command == "history":
            show_history(args.report_id)
        elif args.command == "add-validator":
            manage_validator(args.address, add=True)
        elif args.command == "remove-validator":
            manage_validator(args.address, add=False)
        elif args.command == "set-threshold":
            set_threshold(args.threshold)
    except (ConnectionError, RuntimeError, ValueError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
