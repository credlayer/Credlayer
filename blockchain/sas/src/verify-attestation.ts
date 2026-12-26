import { deriveAttestationPda, getAttestationDecoder } from 'sas-lib';
import { Connection, PublicKey } from '@solana/web3.js';
import dotenv from 'dotenv';

dotenv.config();

const SAS_PROGRAM_ID = new PublicKey('22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG');
const CREDENTIAL_PDA = new PublicKey(
    process.env.CREDENTIAL_PDA || 'HqbQLD9XKhT8rWi3MehEEEJq58airnSBCRC2pV6jjcnf'
);
const SCHEMA_PDA = new PublicKey(
    process.env.SCHEMA_PDA || 'SZiSwcQBLUQcmfhqzuczN55aWvD9LwfTtEZYZhib5H2'
);

async function main() {
    const targetArg = process.argv[2] || process.env.TARGET_WALLET;
    if (!targetArg) {
        throw new Error('Provide a target wallet address as argv[2] or TARGET_WALLET in .env');
    }
    const targetWallet = new PublicKey(targetArg);
    const rpcUrl = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
    const connection = new Connection(rpcUrl, 'confirmed');

    console.log(`🔍 Protocol Verifying Wallet: ${targetWallet.toBase58()}`);

    const [attestationPdaStr] = await deriveAttestationPda({
        credential: CREDENTIAL_PDA.toBase58() as any,
        schema: SCHEMA_PDA.toBase58() as any,
        nonce: targetWallet.toBase58() as any,
    });
    const attestationPda = new PublicKey(attestationPdaStr);
    console.log(`- Fetching Attestation PDA: ${attestationPda.toBase58()}`);

    const accountInfo = await connection.getAccountInfo(attestationPda);
    if (!accountInfo) {
        console.error('❌ REJECTED: Wallet has no CredLayer Trust Score on-chain.');
        process.exitCode = 1;
        return;
    }

    if (!accountInfo.owner.equals(SAS_PROGRAM_ID)) {
        console.error(`❌ REJECTED: Unexpected account owner ${accountInfo.owner.toBase58()}`);
        process.exitCode = 1;
        return;
    }

    const decoded = getAttestationDecoder().decode(new Uint8Array(accountInfo.data));
    if (
        decoded.nonce !== targetWallet.toBase58() ||
        decoded.credential !== CREDENTIAL_PDA.toBase58() ||
        decoded.schema !== SCHEMA_PDA.toBase58()
    ) {
        console.error('❌ REJECTED: Attestation identity does not match wallet/credential/schema.');
        process.exitCode = 1;
        return;
    }

    const expiry = Number(decoded.expiry);
    const nowSeconds = Math.floor(Date.now() / 1000);
    const isExpired = expiry !== 0 && expiry <= nowSeconds;

    const payload = Buffer.from(decoded.data);
    if (payload.length < 6) {
        console.error('❌ REJECTED: Malformed attestation payload.');
        process.exitCode = 1;
        return;
    }

    const trustScore = payload.readUInt16LE(0);
    const riskLength = payload.readUInt32LE(2);
    if (trustScore > 1000 || riskLength !== payload.length - 6) {
        console.error('❌ REJECTED: Invalid trust score payload.');
        process.exitCode = 1;
        return;
    }

    const riskLevel = payload.toString('utf8', 6);
    if (!['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'].includes(riskLevel)) {
        console.error(`❌ REJECTED: Invalid risk level "${riskLevel}".`);
        process.exitCode = 1;
        return;
    }

    console.log('✅ Attestation Found and Decoded!');
    console.log(`- Issuer: ${String(decoded.signer)}`);
    console.log(`- Decoded Trust Score: ${trustScore}`);
    console.log(`- Decoded Risk Level: ${riskLevel}`);
    console.log(`- Expiry: ${expiry === 0 ? 'Never' : new Date(expiry * 1000).toISOString()}`);

    if (isExpired) {
        console.error('🔴 DENIED: Attestation is expired.');
        process.exitCode = 1;
        return;
    }

    if (trustScore >= 800) {
        console.log('🟢 APPROVED: User score meets the >=800 requirement.');
    } else {
        console.log('🔴 DENIED: User score is below 800.');
        process.exitCode = 1;
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});