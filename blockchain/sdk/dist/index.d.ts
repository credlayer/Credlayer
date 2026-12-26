import { PublicKey } from '@solana/web3.js';

declare const DEFAULT_CREDENTIAL_PDA = "HqbQLD9XKhT8rWi3MehEEEJq58airnSBCRC2pV6jjcnf";
declare const DEFAULT_SCHEMA_PDA = "SZiSwcQBLUQcmfhqzuczN55aWvD9LwfTtEZYZhib5H2";
declare const DEFAULT_ISSUER_PUBLIC_KEY = "CnEdG5B2bNiaWLWB7vop3oyR37DThiic8QepJca1ZNJr";
interface CredLayerScore {
    trustScore: number;
    riskLevel: string;
    isValid: boolean;
    expiry: number;
    isExpired: boolean;
}
declare class CredLayerClient {
    private connection;
    private readonly CREDENTIAL_PDA;
    private readonly SCHEMA_PDA;
    constructor(rpcUrl?: string, credentialPdaStr?: string, schemaPdaStr?: string);
    /**
     * Fetches and decodes a wallet's Trust Score directly from the Solana blockchain.
     * @param walletAddress The address of the user being verified.
     */
    getScore(walletAddress: string | PublicKey): Promise<CredLayerScore | null>;
    /**
     * Helper function for Protocols to quickly enforce security rules.
     */
    isApproved(walletAddress: string, minimumScore?: number): Promise<boolean>;
}

export { CredLayerClient, type CredLayerScore, DEFAULT_CREDENTIAL_PDA, DEFAULT_ISSUER_PUBLIC_KEY, DEFAULT_SCHEMA_PDA };
