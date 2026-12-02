package org.immregistries.ehr.shlink.service;

import ca.uhn.fhir.context.FhirContext;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jws;
import io.jsonwebtoken.Jwts;
import org.immregistries.ehr.api.entities.Facility;
import org.immregistries.ehr.api.security.JwtUtils;
import org.immregistries.ehr.fhir.FhirComponentsDispatcher;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.spec.ECGenParameterSpec;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.Inflater;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.immregistries.ehr.shlink.SmartHealthConstants.MAX_CHUNK_SIZE;
import static org.immregistries.ehr.shlink.SmartHealthConstants.SMALLEST_B64_CHAR_CODE;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SmartHealthCardWriterTest {

    private static final String ISSUER = "https://ehr.example/ehr";
    private static KeyPair keyPair;

    @Mock
    private JwtUtils jwtUtils;
    @Mock
    private FhirComponentsDispatcher fhirComponentsDispatcher;
    @InjectMocks
    private SmartHealthCardWriter writer;

    @BeforeAll
    static void keys() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        keyPair = generator.generateKeyPair();
    }

    @BeforeEach
    void signedInUser() {
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken("claude-check", null));
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    private void stubSigning() {
        when(fhirComponentsDispatcher.fhirContext()).thenReturn(FhirContext.forR5Cached());
        when(jwtUtils.getUserKidOrGenerate(any())).thenReturn("kid-1");
        when(jwtUtils.getUserPrivateKey(any())).thenReturn(keyPair.getPrivate());
    }

    /** Joins the chunks' numeric payloads in order and decodes them back to the compact JWS. */
    private static String compactFrom(List<String> chunks) {
        StringBuilder digits = new StringBuilder();
        Pattern chunk = Pattern.compile("shc:/(?:(\\d+)/(\\d+)/)?(\\d+)");
        for (int i = 0; i < chunks.size(); i++) {
            Matcher m = chunk.matcher(chunks.get(i));
            assertThat(m.matches()).as("chunk %s is shc:/[i/n/]digits", i).isTrue();
            if (chunks.size() > 1) {
                assertThat(Integer.parseInt(m.group(1))).isEqualTo(i + 1);
                assertThat(Integer.parseInt(m.group(2))).isEqualTo(chunks.size());
            }
            digits.append(m.group(3));
        }
        assertThat(digits.length() % 2).as("digits come in pairs").isZero();
        StringBuilder compact = new StringBuilder();
        for (int i = 0; i < digits.length(); i += 2) {
            compact.append((char) (Integer.parseInt(digits.substring(i, i + 2)) + SMALLEST_B64_CHAR_CODE));
        }
        return compact.toString();
    }

    private static String patient(int identifiers) {
        StringBuilder json = new StringBuilder("{\"resourceType\":\"Patient\",\"identifier\":[");
        for (int i = 0; i < identifiers; i++) {
            json.append(i == 0 ? "" : ",").append("{\"value\":\"").append(UUID.randomUUID()).append("\"}");
        }
        return json.append("]}").toString();
    }

    private Jws<Claims> verified(String compact) {
        return Jwts.parser().verifyWith(keyPair.getPublic()).zip().add(ShcDeflateCompression.INSTANCE).and()
                .build().parseSignedClaims(compact);
    }

    @Test
    void writesASmallCardAsOneSignedRawDeflatedQrCode() {
        stubSigning();

        List<String> chunks = writer.qrCodeWrite(new Facility(), patient(1), ISSUER).getBody();

        assertThat(chunks).hasSize(1);
        assertThat(chunks.get(0)).startsWith("shc:/").doesNotContain("shc:/1/");
        String compact = compactFrom(chunks);
        Jws<Claims> jws = verified(compact);
        assertThat(jws.getHeader().get("zip")).isEqualTo("DEF");
        assertThat(jws.getHeader().getKeyId()).isEqualTo("kid-1");
        assertThat(jws.getPayload().getIssuer()).isEqualTo(ISSUER);
        Map<?, ?> vc = (Map<?, ?>) jws.getPayload().get("vc");
        assertThat((List<Object>) vc.get("type")).contains("https://smarthealth.cards#health-card");
        Map<?, ?> subject = (Map<?, ?>) vc.get("credentialSubject");
        assertThat(subject.get("fhirVersion")).isEqualTo("5.0.0");
        assertThat(((Map<?, ?>) subject.get("fhirBundle")).get("resourceType")).isEqualTo("Patient");
    }

    @Test
    void payloadIsRawDeflateAsTheSpecRequires() throws Exception {
        stubSigning();

        String compact = compactFrom(writer.qrCodeWrite(new Facility(), patient(1), ISSUER).getBody());

        byte[] payload = Base64.getUrlDecoder().decode(compact.split("\\.")[1]);
        Inflater raw = new Inflater(true);
        raw.setInput(payload);
        byte[] out = new byte[8192];
        int length = raw.inflate(out);
        raw.end();
        assertThat(new String(out, 0, length, StandardCharsets.UTF_8)).contains("\"vc\"");
    }

    @Test
    void splitsALargeCardIntoBalancedChunksWithoutLosingItsLastDigit() {
        stubSigning();

        List<String> chunks = new ArrayList<>(writer.qrCodeWrite(new Facility(), patient(60), ISSUER).getBody());

        assertThat(chunks.size()).isGreaterThan(1);
        chunks.forEach(chunk -> assertThat(chunk.substring(chunk.lastIndexOf('/') + 1).length()).isLessThanOrEqualTo(MAX_CHUNK_SIZE));
        // A dropped character would break the base64url signature: the card must still verify.
        assertThat(verified(compactFrom(chunks)).getPayload().getIssuer()).isEqualTo(ISSUER);
    }

    @Test
    void refusesAResourceThatIsNotJson() {
        when(fhirComponentsDispatcher.fhirContext()).thenReturn(FhirContext.forR5Cached());

        assertThatThrownBy(() -> writer.qrCodeWrite(new Facility(), "{ \"broken\": ", ISSUER)).isInstanceOf(RuntimeException.class);
    }
}
