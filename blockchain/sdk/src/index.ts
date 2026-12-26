import { Connection, PublicKey } from '@solana/web3.js';
import { deriveAttestationPda, getAttestationDecoder } from 'sas-lib';

const SAS_PROGRAM_ID = new PublicKey('22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG');

export const DEFAULT_CREDENTIAL_PDA = 'HqbQLD9XKhT8rWi3MehEEEJq58airnSBCRC2pV6jjcnf';
export const DEFAULT_SCHEMA_PDA = 'SZiSwcQBLUQcmfhqzuczN55aWvD9LwfTtEZYZhib5H2';
export const DEFAULT_ISSUER_PUBLIC_KEY = 'CnEdG5B2bNiaWLWB7vop3oyR37DThiic8QepJca1ZNJr';

export interface CredLayerScore {
    trustScore: number;
    riskLevel: string;
    isValid: boolean;
    expiry: number;
    isExpired: boolean;
}

export class CredLayerClient {
    private connection: Connection;
    // We store these as pure strings to avoid the v1 vs v2 PublicKey/Address conflict
    private readonly CREDENTIAL_PDA: string;
    private readonly SCHEMA_PDA: string;

    constructor(
        rpcUrl: string = 'https://api.devnet.solana.com',
        credentialPdaStr: string = DEFAULT_CREDENTIAL_PDA,
        schemaPdaStr: string = DEFAULT_SCHEMA_PDA
    ) {
        // We stick to the standard v1 Connection that your project already has installed
        this.connection = new Connection(rpcUrl, 'confirmed');
        this.CREDENTIAL_PDA = credentialPdaStr;
        this.SCHEMA_PDA = schemaPdaStr;
    }

    /**
     * Fetches and decodes a wallet's Trust Score directly from the Solana blockchain.
     * @param walletAddress The address of the user being verified.
     */
    async getScore(walletAddress: string | PublicKey): Promise<CredLayerScore | null> {
        try {
            // Ensure we have a string representation of the target wallet
            const targetWalletStr = typeof walletAddress === 'string'
                ? walletAddress
                : walletAddress.toBase58();

            // 1. Derive where the score should be stored
            // We use `as any` here to safely bypass the strict Address type enforcement of sas-lib
            // Also changed 'holder' to 'nonce' to match the sas-lib interface
            const [attestationPdaStr] = await deriveAttestationPda({
                credential: this.CREDENTIAL_PDA as any,
                schema: this.SCHEMA_PDA as any,
                nonce: targetWalletStr as any,
            });

            // Convert the returned string back into a v1 PublicKey so we can fetch it
            const attestationPda = new PublicKey(attestationPdaStr);

            // 2. Fetch from Solana
            const accountInfo = await this.connection.getAccountInfo(attestationPda);

            if (!accountInfo) {
                return null; // Wallet has no score on-chain
            }

            if (!accountInfo.owner.equals(SAS_PROGRAM_ID)) {
                throw new Error('Attestation account is owned by an unexpected program');
            }

            const decoded = getAttestationDecoder().decode(new Uint8Array(accountInfo.data));
            if (
                decoded.nonce !== targetWalletStr ||
                decoded.credential !== this.CREDENTIAL_PDA ||
                decoded.schema !== this.SCHEMA_PDA
            ) {
                throw new Error('Attestation account identity does not match the request');
            }

            const payload = Buffer.from(decoded.data);
            if (payload.length < 6) {
                throw new Error('Attestation score payload is invalid');
            }
            const trustScore = payload.readUInt16LE(0);
            const riskLength = payload.readUInt32LE(2);
            if (trustScore > 1000 || riskLength !== payload.length - 6) {
                throw new Error('Attestation score payload is invalid');
            }
            const riskLevel = payload.toString('utf8', 6);
            if (!['LOW', 'MEDIUM', 'HIGH', 'MINIMAL'].includes(riskLevel)) {
                throw new Error('Attestation risk payload is invalid');
            }

            const expiry = Number(decoded.expiry);
            const nowSeconds = Math.floor(Date.now() / 1000);
            const isExpired = expiry !== 0 && expiry <= nowSeconds;

            return {
                trustScore,
                riskLevel,
                isValid: !isExpired,
                expiry,
                isExpired,
            };

        } catch (error) {
            throw error;
        }
    }

    /**
     * Helper function for Protocols to quickly enforce security rules.
     */
    async isApproved(walletAddress: string, minimumScore: number = 800): Promise<boolean> {
        const scoreData = await this.getScore(walletAddress);
        if (!scoreData || !scoreData.isValid || scoreData.isExpired) return false;

        return scoreData.trustScore >= minimumScore;
    }
}