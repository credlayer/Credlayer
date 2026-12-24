const { Transaction, Connection, Keypair, PublicKey } = require('@solana/web3.js');
const { getCreateAttestationInstruction, deriveAttestationPda } = require('sas-lib');
const bs58 = require('bs58');

async function run() {
    const conn = new Connection('https://api.devnet.solana.com');
    const issuer = Keypair.generate();
    
    // Request airdrop so we have funds to send tx
    console.log("Airdropping...");
    try {
        const airdropSig = await conn.requestAirdrop(issuer.publicKey, 1000000000);
        await conn.confirmTransaction(airdropSig);
    } catch(e) {
        console.log("Airdrop failed:", e.message);
        return;
    }

    const targetWallet = Keypair.generate().publicKey.toBase58();
    const credentialPda = Keypair.generate().publicKey;
    const schemaPda = Keypair.generate().publicKey;
    
    const [attestationPdaStr] = await deriveAttestationPda({
        credential: credentialPda.toBase58(),
        schema: schemaPda.toBase58(),
        nonce: targetWallet,
    });
    
    const scoreBuffer = Buffer.alloc(2);
    scoreBuffer.writeUInt16LE(800, 0);
    const riskBytes = Buffer.from('LOW', 'utf-8');
    const lengthBuffer = Buffer.alloc(4);
    lengthBuffer.writeUInt32LE(riskBytes.length, 0);
    const dataPayload = Buffer.concat([scoreBuffer, lengthBuffer, riskBytes]);

    const v2Ix = getCreateAttestationInstruction({
        payer: issuer.publicKey.toBase58(),
        authority: issuer.publicKey.toBase58(),
        credential: credentialPda.toBase58(),
        schema: schemaPda.toBase58(),
        nonce: targetWallet,
        attestation: attestationPdaStr,
        data: dataPayload,
        expiry: 0n,
    });

    const v1Ix = {
        programId: new PublicKey(v2Ix.programAddress),
        keys: (v2Ix.accounts || []).map((acc) => ({
            pubkey: new PublicKey(acc.address),
            isSigner: acc.role === 2 || acc.role === 3,
            isWritable: acc.role === 1 || acc.role === 3
        })),
        data: Buffer.from(v2Ix.data || new Uint8Array()),
    };

    const { TransactionInstruction } = require('@solana/web3.js');
    const tx = new Transaction().add(new TransactionInstruction(v1Ix));

    console.log("Sending tx...");
    try {
        const txId = await conn.sendTransaction(tx, [issuer]);
        console.log("Tx sent:", txId);
        const confirmation = await conn.confirmTransaction(txId, 'confirmed');
        console.log("Confirmation:", confirmation);
    } catch (e) {
        console.error("ERROR:", e.message);
    }
}
run();
