const { Transaction, Connection, Keypair, SystemProgram } = require('@solana/web3.js');
async function run() {
    const conn = new Connection('https://api.devnet.solana.com');
    const keypair = Keypair.generate();
    const tx = new Transaction().add(
        SystemProgram.transfer({
            fromPubkey: keypair.publicKey,
            toPubkey: keypair.publicKey,
            lamports: 100
        })
    );
    try {
        await conn.sendTransaction(tx, [keypair]);
        console.log("Success");
    } catch (e) {
        console.error("ERROR:", e.message);
    }
}
run();
