"""Small JSON-RPC collector for real Solana transaction evidence."""

from __future__ import annotations

import httpx

from credlayer.services.sybil import is_solana_wallet_address


class SolanaRpcError(RuntimeError):
    pass


class SolanaRpcClient:
    def __init__(self, rpc_url: str, timeout_seconds: float = 15.0):
        if not rpc_url:
            raise SolanaRpcError("SOLANA_RPC_URL is not configured.")
        self.rpc_url = rpc_url
        self.timeout_seconds = timeout_seconds

    async def get_signatures(
        self,
        address: str,
        *,
        limit: int = 100,
    ) -> list[dict]:
        if not is_solana_wallet_address(address):
            raise SolanaRpcError("Invalid Solana wallet address.")
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getSignaturesForAddress",
            "params": [address, {"limit": min(limit, 1000), "commitment": "confirmed"}],
        }
        async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
            try:
                response = await client.post(self.rpc_url, json=payload)
                response.raise_for_status()
                body = response.json()
            except (httpx.RequestError, httpx.HTTPStatusError, ValueError) as exc:
                raise SolanaRpcError("Solana RPC request failed or timed out.") from exc
        if "error" in body:
            raise SolanaRpcError(str(body["error"]))
        return body.get("result") or []

    async def get_transaction(self, signature: str) -> dict:
        payload = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getTransaction",
            "params": [signature, {"encoding": "jsonParsed", "maxSupportedTransactionVersion": 0}],
        }
        async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
            try:
                response = await client.post(self.rpc_url, json=payload)
                response.raise_for_status()
                body = response.json()
            except (httpx.RequestError, httpx.HTTPStatusError, ValueError) as exc:
                raise SolanaRpcError("Solana RPC request failed or timed out.") from exc
        if "error" in body:
            raise SolanaRpcError(str(body["error"]))
        result = body.get("result")
        if not isinstance(result, dict):
            return {}
        return result
