import express, { Request, Response } from 'express';
import cors from 'cors';
import { timingSafeEqual } from 'node:crypto';
import {
    Connection,
    Keypair,
    Transaction,
    PublicKey,
    TransactionInstruction,
    ComputeBudgetProgram,
    SystemProgram,
    LAMPORTS_PER_SOL
} from '@solana/web3.js';
import {
    getCreateAttestationInstruction,
    getCloseAttestationInstruction,
    deriveAttestationPda
} from 'sas-lib';
import bs58 from 'bs58';
import { verifyAttestationAccount } from './attestation';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const approvedOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
app.use(cors({
    origin: approvedOrigins.length > 0
        ? approvedOrigins
        : false,
}));
app.use(express.json());

app.use('/api/v1/attestations', (req: Request, res: Response, next) => {
    const expectedKey = process.env.RELAYER_API_KEY;
    if (!expectedKey) {
        res.status(503).json({ success: false, error: 'Relayer authentication is not configured.' });
        return;
    }

    const providedKey = req.header('x-relayer-api-key') || '';
    const expectedBuffer = Buffer.from(expectedKey);
    const providedBuffer = Buffer.from(providedKey);
    if (
        expectedBuffer.length !== providedBuffer.length
        || !timingSafeEqual(expectedBuffer, providedBuffer)
    ) {
        res.status(401).json({ success: false, error: 'Unauthorized.' });
        return;
    }
    next();
});

const connection = new Connection(
    process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com',
    'confirmed'
);
const SAS_PROGRAM_ID = new PublicKey('22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG');
const DEFAULT_ATTESTATION_TTL_DAYS = 30;

function getAttestationNetwork(): string {
    const configured = (process.env.ATTESTATION_NETWORK || '').trim();
    if (configured) return configured;
    const rpcUrl = (process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com').toLowerCase();
    if (rpcUrl.includes('devnet')) return 'devnet';
    if (rpcUrl.includes('testnet')) return 'testnet';
    return 'mainnet-beta';
}

function isTestNetwork(network: string): boolean {
    return network !== 'mainnet-beta';
}

function decodeTrustAttestation(
    accountData: Buffer,
    targetWallet: PublicKey,
    credentialPda: PublicKey,
    schemaPda: PublicKey,
): { trustScore: number; riskLevel: string; expiry: number } | null {
    // Issuance-time idempotency check: owner is verified by callers; issuer and
    // expiry are deliberately not enforced here (read-side verification does).
    const result = verifyAttestationAccount(
        { owner: SAS_PROGRAM_ID, data: accountData },
        { wallet: targetWallet, credentialPda, schemaPda, programId: SAS_PROGRAM_ID },
    );
    if (!result.attestation) {
        console.log('[Decode] Attestation rejected:', result.status);
        return null;
    }
    return {
        trustScore: result.attestation.trustScore,
        riskLevel: result.attestation.riskLevel,
        expiry: result.attestation.expiry,
    };
}

/** Authorized issuer public keys: ATTESTATION_ISSUERS, ISSUER_PUBLIC_KEY, or derived from ISSUER_PRIVATE_KEY. */
function getAuthorizedIssuers(): string[] {
    const explicit = [process.env.ATTESTATION_ISSUERS, process.env.ISSUER_PUBLIC_KEY]
        .flatMap(value => (value || '').split(','))
        .map(value => value.trim())
        .filter(Boolean);
    if (explicit.length > 0) return explicit;
    try {
        if (process.env.ISSUER_PRIVATE_KEY) {
            return [Keypair.fromSecretKey(bs58.decode(process.env.ISSUER_PRIVATE_KEY)).publicKey.toBase58()];
        }
    } catch {
        /* fall through: unconfigured */
    }
    return [];
}

/**
 * SHARED: Derive attestation PDA with consistent nonce encoding.
 * This ensures GET and POST use identical PDA derivation logic.
 * 
 * CRITICAL: nonce is passed as base58-encoded wallet string.
 * This must match sas-lib's expectations exactly.
 */
async function getAttestationPda(
    wallet: PublicKey,
    credentialPda: PublicKey,
    schemaPda: PublicKey,
): Promise<PublicKey> {
    const walletBase58 = wallet.toBase58();
    const credentialBase58 = credentialPda.toBase58();
    const schemaBase58 = schemaPda.toBase58();

    const [attestationPdaStr] = await deriveAttestationPda({
        credential: credentialBase58 as any,
        schema: schemaBase58 as any,
        nonce: walletBase58 as any,
    });

    return new PublicKey(attestationPdaStr);
}

// Helper function to convert v2-style instructions to v1 TransactionInstruction
function toV1Instruction(ix: any): TransactionInstruction {
    return new TransactionInstruction({
        programId: new PublicKey(ix.programAddress),
        keys: (ix.accounts || []).map((acc: any) => ({
            pubkey: new PublicKey(acc.address),
            isSigner: acc.role === 2 || acc.role === 3,
            isWritable: acc.role === 1 || acc.role === 3
        })),
        data: Buffer.from(ix.data || new Uint8Array()),
    });
}

function isPlaceholder(value: string | undefined): boolean {
    if (!value) return true;
    const trimmed = value.trim();
    return !trimmed || trimmed.includes('YOUR_') || trimmed.includes('HERE') || trimmed.startsWith('replace_with_');
}

function getMissingConfig(): string[] {
    const missing: string[] = [];
    if (isPlaceholder(process.env.CREDENTIAL_PDA)) missing.push('CREDENTIAL_PDA');
    if (isPlaceholder(process.env.SCHEMA_PDA)) missing.push('SCHEMA_PDA');
    if (isPlaceholder(process.env.RELAYER_API_KEY)) missing.push('RELAYER_API_KEY');
    if (isPlaceholder(process.env.ISSUER_PRIVATE_KEY)) {
        missing.push('ISSUER_PRIVATE_KEY');
    } else {
        try {
            Keypair.fromSecretKey(bs58.decode(process.env.ISSUER_PRIVATE_KEY!));
        } catch {
            missing.push('ISSUER_PRIVATE_KEY (invalid base58)');
        }
    }
    if (getAuthorizedIssuers().length === 0) {
        missing.push('ATTESTATION_ISSUERS / ISSUER_PUBLIC_KEY');
    }
    return missing;
}

// Health check endpoint for FastAPI or monitoring tools
app.get('/health', async (_req: Request, res: Response) => {
    const network = getAttestationNetwork();
    const missingConfig = getMissingConfig();
    const minIssuerSolBalance = Number(process.env.MIN_ISSUER_SOL_BALANCE || 0.05);

    let issuerPublicKey: string | null = null;
    let issuerBalanceSol: number | null = null;
    let lowIssuerBalance: boolean | null = null;
    let issuerBalanceError: string | null = null;

    const authorizedIssuers = getAuthorizedIssuers();
    if (authorizedIssuers.length > 0) {
        try {
            const issuerPubkey = new PublicKey(authorizedIssuers[0]);
            issuerPublicKey = issuerPubkey.toBase58();
            const lamports = await connection.getBalance(issuerPubkey, 'confirmed');
            issuerBalanceSol = lamports / LAMPORTS_PER_SOL;
            lowIssuerBalance = issuerBalanceSol < minIssuerSolBalance;
        } catch (error: any) {
            issuerBalanceError = error?.message || 'Failed to fetch issuer balance';
        }
    }

    const healthy = missingConfig.length === 0 && lowIssuerBalance === false && !issuerBalanceError;

    res.json({
        status: healthy ? 'ok' : 'degraded',
        service: 'credlayer-relayer',
        version: '2.0.0-official-decoder',
        environment: process.env.ENVIRONMENT || 'unknown',
        network,
        isTestData: isTestNetwork(network),
        configured: missingConfig.length === 0,
        missingConfig,
        issuerPublicKey,
        issuerBalanceSol,
        minIssuerSolBalance,
        lowIssuerBalance,
        ...(issuerBalanceError ? { issuerBalanceError } : {}),
        commit: process.env.GIT_COMMIT || 'ceafff1'
    });
});

/**
 * GET /api/v1/attestations/:targetWallet
 * 
 * Check if a valid attestation exists for a wallet.
 * 
 * Returns:
 *   200 success=true, verified=true/false
 *   200 success=true, verified=false (no account or decode failed)
 *   500 on env/config errors
 */
app.get('/api/v1/attestations/:targetWallet', async (req: Request, res: Response) => {
    const requestId = Date.now() + Math.random().toString(36).substr(2, 9);

    let targetWallet: PublicKey;
    try {
        targetWallet = new PublicKey(req.params.targetWallet);
    } catch {
        return res.status(400).json({ success: false, error: 'Invalid wallet address.' });
    }

    try {
        const credentialPdaStr = process.env.CREDENTIAL_PDA;
        const schemaPdaStr = process.env.SCHEMA_PDA;
        const authorizedIssuers = getAuthorizedIssuers();

        // Fail closed: without the credential, schema and an issuer allow-list we cannot verify authenticity.
        if (!credentialPdaStr || !schemaPdaStr || authorizedIssuers.length === 0) {
            console.error(`[CHECK-${requestId}] ERROR: Missing credential, schema or issuer configuration`);
            return res.status(503).json({ success: false, error: 'Attestation verification is not configured.' });
        }

        const credentialPda = new PublicKey(credentialPdaStr);
        const schemaPda = new PublicKey(schemaPdaStr);
        const attestationPda = await getAttestationPda(targetWallet, credentialPda, schemaPda);
        const accountInfo = await connection.getAccountInfo(attestationPda);

        const check = verifyAttestationAccount(accountInfo, {
            wallet: targetWallet,
            credentialPda,
            schemaPda,
            programId: SAS_PROGRAM_ID,
            authorizedIssuers,
            nowSeconds: Math.floor(Date.now() / 1000),
        });
        const network = getAttestationNetwork();
        console.log(`[CHECK-${requestId}] wallet=${targetWallet.toBase58()} status=${check.status}`);

        return res.json({
            success: true,
            data: {
                verified: check.status === 'verified',
                status: check.status,
                attestation: check.attestation,
                attestationPda: attestationPda.toBase58(),
                network,
                isTestData: isTestNetwork(network),
            },
        });
    } catch (error) {
        // An RPC or derivation failure is NOT "no attestation": report it as unavailable.
        console.error(`[CHECK-${requestId}] ERROR:`, error);
        return res.status(503).json({ success: false, error: 'Attestation lookup unavailable.' });
    }
});

/**
 * POST /api/v1/attestations/issue
 * 
 * Create a new attestation on-chain, or return existing if valid.
 * 
 * Returns:
 *   200 success=true, alreadyExists=false (created)
 *   200 success=true, alreadyExists=true (already exists and valid)
 *   409 success=false (PDA occupied by corrupt/invalid account)
 *   400 invalid request
 *   500 internal error
 */
app.post('/api/v1/attestations/issue', async (req: Request, res: Response) => {
    const requestId = Date.now() + Math.random().toString(36).substr(2, 9);
    console.log(`[ISSUE-${requestId}] TRACE: POST /api/v1/attestations/issue`);
    
    let attestationPda: PublicKey | undefined;
    let targetWalletKey: PublicKey | undefined;
    try {
        const { targetWallet, trustScore, riskLevel, ttlDays, expiresAt, refresh, forceReissue } = req.body;
        const shouldRefresh = Boolean(refresh || forceReissue);
        const network = getAttestationNetwork();
        const testData = isTestNetwork(network);

        if (!targetWallet || trustScore === undefined || !riskLevel) {
            console.log(`[ISSUE-${requestId}] ERROR: Missing required parameters`);
            return res.status(400).json({
                error: "Missing required parameters: targetWallet, trustScore, or riskLevel"
            });
        }

        if (!Number.isInteger(trustScore) || trustScore < 0 || trustScore > 1000) {
            return res.status(400).json({ success: false, error: "Invalid trust score" });
        }

        if (!["LOW", "MEDIUM", "HIGH", "MINIMAL"].includes(String(riskLevel).toUpperCase())) {
            return res.status(400).json({ success: false, error: "Invalid risk level" });
        }
        const normalizedRiskLevel = String(riskLevel).toUpperCase();

        const nowSeconds = Math.floor(Date.now() / 1000);
        let expiryBigInt: bigint;
        if (expiresAt !== undefined && expiresAt !== null) {
            const parsedExpiresAt = Number(expiresAt);
            if (!Number.isInteger(parsedExpiresAt) || parsedExpiresAt < 0 || (parsedExpiresAt !== 0 && parsedExpiresAt <= nowSeconds)) {
                return res.status(400).json({ success: false, error: "Invalid expiresAt timestamp" });
            }
            expiryBigInt = BigInt(parsedExpiresAt);
        } else if (ttlDays !== undefined && ttlDays !== null) {
            const parsedTtlDays = Number(ttlDays);
            if (!Number.isFinite(parsedTtlDays) || parsedTtlDays < 0) {
                return res.status(400).json({ success: false, error: "Invalid ttlDays" });
            }
            expiryBigInt = parsedTtlDays === 0 ? 0n : BigInt(nowSeconds + Math.round(parsedTtlDays * 86400));
        } else {
            expiryBigInt = BigInt(nowSeconds + DEFAULT_ATTESTATION_TTL_DAYS * 86400);
        }

        const credentialPdaStr = process.env.CREDENTIAL_PDA;
        const schemaPdaStr = process.env.SCHEMA_PDA;

        if (!credentialPdaStr || !schemaPdaStr) {
            console.log(`[ISSUE-${requestId}] ERROR: Missing credential or schema PDA`);
            return res.status(500).json({
                error: "Relayer environment variables are unconfigured. Check your .env file."
            });
        }

        const wallet = new PublicKey(targetWallet);
        targetWalletKey = wallet;
        const credentialPda = new PublicKey(credentialPdaStr);
        const schemaPda = new PublicKey(schemaPdaStr);
        
        // Derive attestation PDA using shared helper
        attestationPda = await getAttestationPda(wallet, credentialPda, schemaPda);
        
        console.log(`[ISSUE-${requestId}] PDA_DEBUG: {
  wallet: ${wallet.toBase58()},
  credential: ${credentialPda.toBase58()},
  schema: ${schemaPda.toBase58()},
  nonce: ${wallet.toBase58()},
  attestationPda: ${attestationPda.toBase58()}
}`);

        console.log(`[ISSUE-${requestId}] TRACE: Checking if attestation already exists on-chain...`);
        const existingAccount = await connection.getAccountInfo(attestationPda);
        
        console.log(`[ISSUE-${requestId}] ACCOUNT_DEBUG: {
  exists: ${existingAccount !== null},
  owner: ${existingAccount?.owner.toBase58() || 'N/A'},
  expectedOwner: ${SAS_PROGRAM_ID.toBase58()},
  ownerMatch: ${existingAccount?.owner.equals(SAS_PROGRAM_ID) || false},
  dataLength: ${existingAccount?.data.length || 0},
  lamports: ${existingAccount?.lamports || 0}
}`);
        
        let needsCloseBeforeCreate = false;
        if (existingAccount) {
            // Verify owner is SAS_PROGRAM_ID
            if (!existingAccount.owner.equals(SAS_PROGRAM_ID)) {
                console.error(`[ISSUE-${requestId}] CONFLICT: PDA owned by different program`);
                return res.status(409).json({
                    success: false,
                    error: "Attestation PDA is occupied by an account owned by another program.",
                    attestationPda: attestationPda.toBase58(),
                    owner: existingAccount.owner.toBase58(),
                    expectedOwner: SAS_PROGRAM_ID.toBase58()
                });
            }

            // Try to decode as valid attestation
            const existingAttestation = decodeTrustAttestation(
                existingAccount.data,
                wallet,
                credentialPda,
                schemaPda
            );
            
            if (existingAttestation) {
                const isExpired = existingAttestation.expiry !== 0 && existingAttestation.expiry <= nowSeconds;
                if (!shouldRefresh && !isExpired) {
                    console.log(`[ISSUE-${requestId}] SUCCESS: Valid attestation already exists`);
                    console.log(`[ISSUE-${requestId}] ATTESTATION: trustScore=${existingAttestation.trustScore}, riskLevel=${existingAttestation.riskLevel}`);
                    
                    return res.json({
                        success: true,
                        alreadyExists: true,
                        refreshed: false,
                        txHash: null,
                        attestationPda: attestationPda.toBase58(),
                        wallet: targetWallet,
                        trustScore: existingAttestation.trustScore,
                        riskLevel: existingAttestation.riskLevel,
                        expiry: existingAttestation.expiry,
                        expiresAt: existingAttestation.expiry > 0 ? new Date(existingAttestation.expiry * 1000).toISOString() : null,
                        network,
                        isTestData: testData,
                    });
                }

                needsCloseBeforeCreate = true;
                console.log(`[ISSUE-${requestId}] TRACE: Existing attestation will be closed and reissued (refresh=${shouldRefresh}, isExpired=${isExpired})`);
            } else {
                // Account exists but cannot be decoded as valid attestation
                console.error(`[ISSUE-${requestId}] CONFLICT: PDA contains invalid attestation data`);
                console.error(`[ISSUE-${requestId}] DIAGNOSTIC: accountOwnerIsValid=${existingAccount.owner.equals(SAS_PROGRAM_ID)}, canDecode=false`);
                console.error(`[ISSUE-${requestId}] DATA_DUMP: first 32 bytes: ${existingAccount.data.subarray(0, 32).toString('hex')}`);
                
                return res.status(409).json({
                    success: false,
                    error: "Attestation PDA already exists but contains invalid or unrecognized data. Cannot overwrite existing account.",
                    attestationPda: attestationPda.toBase58(),
                    details: {
                        accountExists: true,
                        validOwner: existingAccount.owner.equals(SAS_PROGRAM_ID),
                        canDecode: false,
                        dataLength: existingAccount.data.length,
                        lamports: existingAccount.lamports
                    }
                });
            }
        }

        console.log(`[ISSUE-${requestId}] TRACE: ${needsCloseBeforeCreate ? 'Closing and reissuing attestation' : 'No existing attestation found, proceeding with creation'}...`);

        const issuerKey = process.env.ISSUER_PRIVATE_KEY;
        if (!issuerKey) {
            return res.status(500).json({
                error: "Relayer environment variables are unconfigured. Check your .env file."
            });
        }

        if (issuerKey.includes('YOUR_') || issuerKey.includes('HERE') || issuerKey.length < 32) {
            return res.status(500).json({
                error: "ISSUER_PRIVATE_KEY in .env is still a placeholder. Please set it to a valid Base58 private key.",
                hint: "Generate a keypair using: solana-keygen new --outfile keypair.json, then use the private key"
            });
        }

        if (credentialPdaStr.includes('YOUR_') || credentialPdaStr.includes('HERE') || credentialPdaStr.length < 32) {
            return res.status(500).json({
                error: "CREDENTIAL_PDA in .env is still a placeholder. Please run the SAS credential creation script.",
                hint: "Run: cd ../sas && npm run create-credential"
            });
        }

        if (schemaPdaStr.includes('YOUR_') || schemaPdaStr.includes('HERE') || schemaPdaStr.length < 32) {
            return res.status(500).json({
                error: "SCHEMA_PDA in .env is still a placeholder. Please run the SAS schema creation script.",
                hint: "Run: cd ../sas && npm run create-schema"
            });
        }

        let issuer: Keypair;
        try {
            issuer = Keypair.fromSecretKey(bs58.decode(issuerKey));
        } catch (error) {
            return res.status(500).json({
                error: "Invalid ISSUER_PRIVATE_KEY format. Must be a Base58-encoded private key.",
                hint: "The key should be a Base58 string (like: 5Kb8d...)"
            });
        }

        console.log(`[ISSUE-${requestId}] TRACE: Creating transaction for wallet: ${wallet.toBase58()}`);
        console.log(`[ISSUE-${requestId}] TRACE: Using issuer: ${issuer.publicKey.toBase58()}`);

        // Encode score payload (u16 trust_score + Borsh string with length prefix)
        const scoreBuffer = Buffer.alloc(2);
        scoreBuffer.writeUInt16LE(trustScore, 0);
        
        const riskBytes = Buffer.from(normalizedRiskLevel, 'utf-8');
        const lengthBuffer = Buffer.alloc(4);
        lengthBuffer.writeUInt32LE(riskBytes.length, 0);
        
        const dataPayload = Buffer.concat([scoreBuffer, lengthBuffer, riskBytes]);
        console.log(`[ISSUE-${requestId}] PAYLOAD_DEBUG: trustScore=${trustScore}, riskLevel=${normalizedRiskLevel}, expiry=${expiryBigInt}, payloadLen=${dataPayload.length}, payloadHex=${dataPayload.toString('hex')}`);

        // Build instruction(s) with identical nonce encoding
        const instructions: TransactionInstruction[] = [
            ComputeBudgetProgram.setComputeUnitPrice({
                microLamports: 100000,
            }),
        ];

        if (needsCloseBeforeCreate) {
            const closeIxV2 = getCloseAttestationInstruction({
                payer: issuer.publicKey.toBase58() as any,
                authority: issuer.publicKey.toBase58() as any,
                credential: credentialPda.toBase58() as any,
                attestation: attestationPda.toBase58() as any,
            });
            instructions.push(toV1Instruction(closeIxV2));
        }

        const v2Ix = getCreateAttestationInstruction({
            payer: issuer.publicKey.toBase58() as any,
            authority: issuer.publicKey.toBase58() as any,
            credential: credentialPda.toBase58() as any,
            schema: schemaPda.toBase58() as any,
            nonce: wallet.toBase58() as any,  // ✅ CONSISTENT: wallet.toBase58()
            attestation: attestationPda.toBase58() as any,
            data: dataPayload as any,
            expiry: expiryBigInt,
        });

        instructions.push(toV1Instruction(v2Ix));
        const tx = new Transaction().add(...instructions);

        const latestBlockhash = await connection.getLatestBlockhash('confirmed');
        tx.recentBlockhash = latestBlockhash.blockhash;
        tx.feePayer = issuer.publicKey;

        console.log(`[ISSUE-${requestId}] TRACE: Sending transaction...`);
        const txId = await connection.sendTransaction(tx, [issuer], {
            skipPreflight: false,
            preflightCommitment: 'confirmed'
        });
        console.log(`[ISSUE-${requestId}] TRACE: Transaction submitted, txId = ${txId}`);
        
        const confirmation = await connection.confirmTransaction({
            signature: txId,
            blockhash: latestBlockhash.blockhash,
            lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
        }, 'confirmed');
        
        if (confirmation.value.err) {
            throw new Error(`Attestation transaction failed: ${JSON.stringify(confirmation.value.err)}`);
        }

        console.log(`[ISSUE-${requestId}] SUCCESS: Attestation ${needsCloseBeforeCreate ? 'refreshed' : 'created'}! Tx Hash: ${txId}`);

        const expiryNumber = Number(expiryBigInt);
        return res.json({
            success: true,
            alreadyExists: false,
            refreshed: needsCloseBeforeCreate,
            txHash: txId,
            attestationPda: attestationPda.toBase58(),
            wallet: targetWallet,
            trustScore,
            riskLevel: normalizedRiskLevel,
            expiry: expiryNumber,
            expiresAt: expiryNumber > 0 ? new Date(expiryNumber * 1000).toISOString() : null,
            network,
            isTestData: testData,
        });

    } catch (error: any) {
        console.error(`[ISSUE-${requestId}] ERROR:`, error);
        
        // Handle race condition: check if attestation was created by another request
        if (attestationPda && targetWalletKey) {
            try {
                console.log(`[ISSUE-${requestId}] TRACE: Checking for race condition at attestationPda = ${attestationPda.toBase58()}`);
                const accountInfo = await connection.getAccountInfo(attestationPda);
                if (accountInfo) {
                    console.log(`[ISSUE-${requestId}] TRACE: Account exists in race check, attempting to decode...`);
                    const existingAttestation = accountInfo.owner.equals(SAS_PROGRAM_ID)
                        ? decodeTrustAttestation(
                            accountInfo.data,
                            targetWalletKey,
                            new PublicKey(process.env.CREDENTIAL_PDA!),
                            new PublicKey(process.env.SCHEMA_PDA!),
                        )
                        : null;
                    
                    if (existingAttestation) {
                        const network = getAttestationNetwork();
                        console.log(`[ISSUE-${requestId}] RACE_CONDITION: Attestation was created by concurrent request`);
                        return res.json({
                            success: true,
                            alreadyExists: true,
                            refreshed: false,
                            txHash: null,
                            attestationPda: attestationPda.toBase58(),
                            wallet: targetWalletKey.toBase58(),
                            trustScore: existingAttestation.trustScore,
                            riskLevel: existingAttestation.riskLevel,
                            expiry: existingAttestation.expiry,
                            expiresAt: existingAttestation.expiry > 0 ? new Date(existingAttestation.expiry * 1000).toISOString() : null,
                            network,
                            isTestData: isTestNetwork(network),
                        });
                    }
                }
            } catch (verificationError) {
                console.error(`[ISSUE-${requestId}] ERROR in race condition check:`, verificationError);
            }
        }
        
        return res.status(500).json({
            success: false,
            error: error.message || "Failed to process on-chain attestation"
        });
    }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`🚀 CredLayer Relayer active on http://localhost:${PORT}`);
    console.log(`Environment: ${process.env.ENVIRONMENT || 'unknown'}`);
    console.log(`Solana RPC: ${process.env.SOLANA_RPC_URL || 'default'}`);
});

