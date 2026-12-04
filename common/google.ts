import { createRemoteJWKSet, jwtVerify } from "jose";

export interface GoogleClaims {
    sub: string;
    email?: string;
    email_verified?: boolean;
    hd?: string;
    name?: string;
    given_name?: string;
    family_name?: string;
}

// google's public keys, jose caches them
const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

// wrapped in an object so tests can swap verify out instead of needing real google tokens
export const google = {
    // checks signature, issuer, audience (our client id) and expiry, throws if any is wrong
    async verify(idToken: string): Promise<GoogleClaims> {
        const { payload } = await jwtVerify(idToken, jwks, {
            issuer: ["accounts.google.com", "https://accounts.google.com"],
            audience: Deno.env.get("GOOGLE_CLIENT_ID")!,
        });
        return payload as unknown as GoogleClaims;
    },
};
