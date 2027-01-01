"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if ((from && typeof from === "object") || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, {
          get: () => from[key],
          enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable,
        });
  }
  return to;
};
var __toCommonJS = (mod) =>
  __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  CredLayerClient: () => CredLayerClient,
  DEFAULT_CREDENTIAL_PDA: () => DEFAULT_CREDENTIAL_PDA,
  DEFAULT_ISSUER_PUBLIC_KEY: () => DEFAULT_ISSUER_PUBLIC_KEY,
  DEFAULT_SCHEMA_PDA: () => DEFAULT_SCHEMA_PDA,
});
module.exports = __toCommonJS(index_exports);
var import_web3 = require("@solana/web3.js");
var import_sas_lib = require("sas-lib");
var SAS_PROGRAM_ID = new import_web3.PublicKey(
  "22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG"
);
var DEFAULT_CREDENTIAL_PDA = "HqbQLD9XKhT8rWi3MehEEEJq58airnSBCRC2pV6jjcnf";
var DEFAULT_SCHEMA_PDA = "SZiSwcQBLUQcmfhqzuczN55aWvD9LwfTtEZYZhib5H2";
var DEFAULT_ISSUER_PUBLIC_KEY = "CnEdG5B2bNiaWLWB7vop3oyR37DThiic8QepJca1ZNJr";
var CredLayerClient = class {
  connection;
  // We store these as pure strings to avoid the v1 vs v2 PublicKey/Address conflict
  CREDENTIAL_PDA;
  SCHEMA_PDA;
  constructor(
    rpcUrl = "https://api.devnet.solana.com",
    credentialPdaStr = DEFAULT_CREDENTIAL_PDA,
    schemaPdaStr = DEFAULT_SCHEMA_PDA
  ) {
    this.connection = new import_web3.Connection(rpcUrl, "confirmed");
    this.CREDENTIAL_PDA = credentialPdaStr;
    this.SCHEMA_PDA = schemaPdaStr;
  }
  /**
   * Fetches and decodes a wallet's Trust Score directly from the Solana blockchain.
   * @param walletAddress The address of the user being verified.
   */
  async getScore(walletAddress) {
    try {
      const targetWalletStr =
        typeof walletAddress === "string"
          ? walletAddress
          : walletAddress.toBase58();
      const [attestationPdaStr] = await (0,
      import_sas_lib.deriveAttestationPda)({
        credential: this.CREDENTIAL_PDA,
        schema: this.SCHEMA_PDA,
        nonce: targetWalletStr,
      });
      const attestationPda = new import_web3.PublicKey(attestationPdaStr);
      const accountInfo = await this.connection.getAccountInfo(attestationPda);
      if (!accountInfo) {
        return null;
      }
      if (!accountInfo.owner.equals(SAS_PROGRAM_ID)) {
        throw new Error(
          "Attestation account is owned by an unexpected program"
        );
      }
      const decoded = (0, import_sas_lib.getAttestationDecoder)().decode(
        new Uint8Array(accountInfo.data)
      );
      if (
        decoded.nonce !== targetWalletStr ||
        decoded.credential !== this.CREDENTIAL_PDA ||
        decoded.schema !== this.SCHEMA_PDA
      ) {
        throw new Error(
          "Attestation account identity does not match the request"
        );
      }
      const payload = Buffer.from(decoded.data);
      if (payload.length < 6) {
        throw new Error("Attestation score payload is invalid");
      }
      const trustScore = payload.readUInt16LE(0);
      const riskLength = payload.readUInt32LE(2);
      if (trustScore > 1e3 || riskLength !== payload.length - 6) {
        throw new Error("Attestation score payload is invalid");
      }
      const riskLevel = payload.toString("utf8", 6);
      if (!["LOW", "MEDIUM", "HIGH", "MINIMAL"].includes(riskLevel)) {
        throw new Error("Attestation risk payload is invalid");
      }
      const expiry = Number(decoded.expiry);
      const nowSeconds = Math.floor(Date.now() / 1e3);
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
  async isApproved(walletAddress, minimumScore = 800) {
    const scoreData = await this.getScore(walletAddress);
    if (!scoreData || !scoreData.isValid || scoreData.isExpired) return false;
    return scoreData.trustScore >= minimumScore;
  }
};
// Annotate the CommonJS export names for ESM import in node:
0 &&
  (module.exports = {
    CredLayerClient,
    DEFAULT_CREDENTIAL_PDA,
    DEFAULT_ISSUER_PUBLIC_KEY,
    DEFAULT_SCHEMA_PDA,
  });
