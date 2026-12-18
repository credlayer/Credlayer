import { PublicKey } from '@solana/web3.js';
import { getAttestationDecoder } from 'sas-lib';

export const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'MINIMAL'] as const;

export type AttestationStatus =
    | 'verified'
    | 'not_found'
    | 'expired'
    | 'invalid_owner'
    | 'invalid_issuer'
    | 'invalid_credential'
    | 'invalid_schema'
    | 'invalid_nonce'
    | 'invalid_data';

export interface AttestationEvidence {
    trustScore: number;
    riskLevel: string;
    /** Unix seconds; 0 means the attestation never expires. */
    expiry: number;
    issuer: string;
}

export interface AttestationCheck {
    status: AttestationStatus;
    attestation: AttestationEvidence | null;
}

export interface AccountLike {
    owner: PublicKey;
    data: Buffer | Uint8Array;
}

export interface VerifyParams {
    wallet: PublicKey;
    credentialPda: PublicKey;
    schemaPda: PublicKey;
    programId: PublicKey;
    /** When set, the attestation signer must be one of these issuers. */
    authorizedIssuers?: string[];
    /** Unix seconds; when set, expired attestations are rejected. */
    nowSeconds?: number;
}

/**
 * Verify an attestation account and decode its trust payload using sas-lib.
 * Pure: no network access. Callers fetch the account and pass it in.
 *
 * Checks, in order: account exists, owned by the SAS program, nonce is the
 * wallet, credential and schema match, signer is an authorized issuer
 * (when provided), not expired (when a clock is provided), payload is valid.
 */
export function verifyAttestationAccount(
    account: AccountLike | null,
    params: VerifyParams,
): AttestationCheck {
    const fail = (status: AttestationStatus): AttestationCheck => ({ status, attestation: null });
    if (!account) return fail('not_found');
    if (!account.owner.equals(params.programId)) return fail('invalid_owner');

    let decoded;
    try {
        decoded = getAttestationDecoder().decode(new Uint8Array(account.data));
    } catch {
        return fail('invalid_data');
    }

    if (decoded.nonce !== params.wallet.toBase58()) return fail('invalid_nonce');
    if (decoded.credential !== params.credentialPda.toBase58()) return fail('invalid_credential');
    if (decoded.schema !== params.schemaPda.toBase58()) return fail('invalid_schema');
    if (params.authorizedIssuers && !params.authorizedIssuers.includes(String(decoded.signer))) {
        return fail('invalid_issuer');
    }

    const expiry = Number(decoded.expiry);
    if (params.nowSeconds !== undefined && expiry !== 0 && expiry <= params.nowSeconds) {
        return fail('expired');
    }

    // Payload: u16 trust_score + u32 length + UTF-8 risk_level
    const payload = Buffer.from(decoded.data);
    if (payload.length < 6) return fail('invalid_data');
    const trustScore = payload.readUInt16LE(0);
    const riskLength = payload.readUInt32LE(2);
    if (trustScore > 1000 || riskLength !== payload.length - 6) return fail('invalid_data');
    const riskLevel = payload.toString('utf8', 6);
    if (!(RISK_LEVELS as readonly string[]).includes(riskLevel)) return fail('invalid_data');

    return {
        status: 'verified',
        attestation: { trustScore, riskLevel, expiry, issuer: String(decoded.signer) },
    };
}
