import test from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey } from '@solana/web3.js';
import { getAttestationEncoder } from 'sas-lib';
import { verifyAttestationAccount } from '../src/attestation';

const PROGRAM = new PublicKey('22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG');
const wallet = Keypair.generate().publicKey;
const credential = Keypair.generate().publicKey;
const schema = Keypair.generate().publicKey;
const issuer = Keypair.generate().publicKey;
const NOW = 1_800_000_000;

function payload(score: number, risk: string): Uint8Array {
    const risk_ = Buffer.from(risk);
    const b = Buffer.alloc(6 + risk_.length);
    b.writeUInt16LE(score, 0);
    b.writeUInt32LE(risk_.length, 2);
    risk_.copy(b, 6);
    return new Uint8Array(b);
}

function account(over: Record<string, unknown> = {}, owner = PROGRAM) {
    const data = getAttestationEncoder().encode({
        nonce: wallet.toBase58() as any,
        credential: credential.toBase58() as any,
        schema: schema.toBase58() as any,
        data: payload(820, 'LOW'),
        signer: issuer.toBase58() as any,
        expiry: 0n,
        tokenAccount: Keypair.generate().publicKey.toBase58() as any,
        ...over,
    } as any);
    return { owner, data: Buffer.from(data) };
}

const params = {
    wallet, credentialPda: credential, schemaPda: schema, programId: PROGRAM,
    authorizedIssuers: [issuer.toBase58()], nowSeconds: NOW,
};

test('valid attestation is verified with score, risk and issuer', () => {
    const r = verifyAttestationAccount(account(), params);
    assert.equal(r.status, 'verified');
    assert.deepEqual(r.attestation, { trustScore: 820, riskLevel: 'LOW', expiry: 0, issuer: issuer.toBase58() });
});

test('missing account is not_found', () => {
    assert.equal(verifyAttestationAccount(null, params).status, 'not_found');
});

test('expired attestation is rejected; future expiry accepted', () => {
    assert.equal(verifyAttestationAccount(account({ expiry: BigInt(NOW - 1) }), params).status, 'expired');
    assert.equal(verifyAttestationAccount(account({ expiry: BigInt(NOW + 100) }), params).status, 'verified');
});

test('unauthorized issuer is rejected', () => {
    const r = verifyAttestationAccount(account({ signer: Keypair.generate().publicKey.toBase58() }), params);
    assert.equal(r.status, 'invalid_issuer');
    assert.equal(r.attestation, null);
});

test('wrong schema, credential, nonce and owner are rejected', () => {
    const other = Keypair.generate().publicKey.toBase58() as any;
    assert.equal(verifyAttestationAccount(account({ schema: other }), params).status, 'invalid_schema');
    assert.equal(verifyAttestationAccount(account({ credential: other }), params).status, 'invalid_credential');
    assert.equal(verifyAttestationAccount(account({ nonce: other }), params).status, 'invalid_nonce');
    assert.equal(verifyAttestationAccount(account({}, Keypair.generate().publicKey), params).status, 'invalid_owner');
});

test('malformed payload is rejected', () => {
    assert.equal(verifyAttestationAccount(account({ data: payload(2000, 'LOW') }), params).status, 'invalid_data');
    assert.equal(verifyAttestationAccount(account({ data: payload(5, 'BOGUS') }), params).status, 'invalid_data');
});
