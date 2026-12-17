BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def is_solana_address(address: str) -> bool:
    if not 32 <= len(address) <= 44 or any(char not in BASE58_ALPHABET for char in address):
        return False
    value = 0
    for char in address:
        value = value * 58 + BASE58_ALPHABET.index(char)
    leading_zeroes = len(address) - len(address.lstrip("1"))
    decoded = (b"\x00" * leading_zeroes) + (
        value.to_bytes((value.bit_length() + 7) // 8, "big") if value else b""
    )
    return len(decoded) == 32
