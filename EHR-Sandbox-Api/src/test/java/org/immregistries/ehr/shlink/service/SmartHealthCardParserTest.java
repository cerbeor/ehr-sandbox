package org.immregistries.ehr.shlink.service;

import io.jsonwebtoken.Jwts;
import org.immregistries.ehr.shlink.model.ShCardClaims;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.spec.ECGenParameterSpec;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SmartHealthCardParserTest {

    private static final String CLAIMS = "{\"iss\":\"https://iis.example/iis\",\"vc\":{\"type\":[\"https://smarthealth.cards#health-card\"],"
            + "\"credentialSubject\":{\"fhirVersion\":\"5.0.0\",\"fhirBundle\":{\"resourceType\":\"Bundle\",\"type\":\"collection\"}}}}";
    private static KeyPair keyPair;
    private static KeyPair otherKeyPair;

    private final SmartHealthCardParser parser = new SmartHealthCardParser();

    @BeforeAll
    static void keys() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        keyPair = generator.generateKeyPair();
        otherKeyPair = generator.generateKeyPair();
    }

    private static String rawDeflatedCard() {
        return Jwts.builder().content(CLAIMS).compressWith(ShcDeflateCompression.INSTANCE).signWith(keyPair.getPrivate()).compact();
    }

    private static String zlibCard() {
        return Jwts.builder().content(CLAIMS).compressWith(Jwts.ZIP.DEF).signWith(keyPair.getPrivate()).compact();
    }

    private static void assertBundle(ShCardClaims.VerifiableCredential vc) {
        assertThat(vc.getType()).containsExactly("https://smarthealth.cards#health-card");
        assertThat(vc.getCredentialSubject().getFhirVersion()).isEqualTo("5.0.0");
        assertThat(vc.getCredentialSubject().getFhirBundle().get("resourceType").asText()).isEqualTo("Bundle");
    }

    @Test
    void verifiesAndReadsASpecCompliantRawDeflatedCard() throws Exception {
        assertBundle(parser.parseVCFromCompactJwt(keyPair.getPublic(), rawDeflatedCard()));
    }

    @Test
    void verifiesAndReadsAZlibCardAsTheIisSandboxWritesThem() throws Exception {
        assertBundle(parser.parseVCFromCompactJwt(keyPair.getPublic(), zlibCard()));
    }

    @Test
    void refusesACardSignedWithAnotherKey() {
        assertThatThrownBy(() -> parser.parseVCFromCompactJwt(otherKeyPair.getPublic(), rawDeflatedCard()))
                .isInstanceOf(io.jsonwebtoken.security.SignatureException.class);
    }

    @Test
    void readsBothFormatsWithoutVerifying() throws Exception {
        assertBundle(parser.parseVCFromCompactJwtUnsecure(rawDeflatedCard()));
        assertBundle(parser.parseVCFromCompactJwtUnsecure(zlibCard()));
    }

    @Test
    void failsOnATruncatedCardInsteadOfHanging() {
        String compact = rawDeflatedCard();
        String[] parts = compact.split("\\.");
        String truncated = parts[0] + "." + parts[1].substring(0, parts[1].length() / 2) + "." + parts[2];

        org.junit.jupiter.api.Assertions.assertTimeoutPreemptively(java.time.Duration.ofSeconds(5), () ->
                assertThatThrownBy(() -> parser.parseVCFromCompactJwtUnsecure(truncated)).isInstanceOf(RuntimeException.class));
    }
}
