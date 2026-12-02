package org.immregistries.ehr.shlink.service;

import io.jsonwebtoken.CompressionException;
import io.jsonwebtoken.Jwts;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.spec.ECGenParameterSpec;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.zip.DataFormatException;
import java.util.zip.Deflater;
import java.util.zip.DeflaterOutputStream;
import java.util.zip.Inflater;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

class ShcDeflateCompressionTest {

    private static final String CLAIMS = "{\"iss\":\"https://ehr.example/ehr\",\"vc\":{\"credentialSubject\":{\"fhirBundle\":{\"resourceType\":\"Patient\"}}}}";
    private static KeyPair keyPair;

    @BeforeAll
    static void keys() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        keyPair = generator.generateKeyPair();
    }

    private static byte[] compress(String text) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (OutputStream stream = ShcDeflateCompression.INSTANCE.compress(out)) {
            stream.write(text.getBytes(StandardCharsets.UTF_8));
        }
        return out.toByteArray();
    }

    private static byte[] zlib(String text) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (DeflaterOutputStream stream = new DeflaterOutputStream(out, new Deflater())) {
            stream.write(text.getBytes(StandardCharsets.UTF_8));
        }
        return out.toByteArray();
    }

    @Test
    void isTheDefAlgorithm() {
        assertThat(ShcDeflateCompression.INSTANCE.getId()).isEqualTo("DEF");
    }

    @Test
    void compressesToRawDeflateThatASpecReaderInflates() throws Exception {
        byte[] compressed = compress(CLAIMS);

        Inflater raw = new Inflater(true);
        raw.setInput(compressed);
        byte[] out = new byte[4096];
        int length = raw.inflate(out);
        raw.end();

        assertThat(new String(out, 0, length, StandardCharsets.UTF_8)).isEqualTo(CLAIMS);
        assertThat(compressed[0] & 0xff).as("no zlib header (0x78)").isNotEqualTo(0x78);
    }

    @Test
    void decompressesItsOwnOutput() throws Exception {
        byte[] back = ShcDeflateCompression.INSTANCE.decompress(new ByteArrayInputStream(compress(CLAIMS))).readAllBytes();

        assertThat(new String(back, StandardCharsets.UTF_8)).isEqualTo(CLAIMS);
    }

    @Test
    void alsoInflatesZlibWrappedPayloadsAsJjwtWritesThem() throws Exception {
        assertThat(new String(ShcDeflateCompression.inflate(zlib(CLAIMS)), StandardCharsets.UTF_8)).isEqualTo(CLAIMS);
    }

    @Test
    void rejectsGarbageWithTheRawDeflateError() {
        assertThatThrownBy(() -> ShcDeflateCompression.inflate("not deflate at all".getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(DataFormatException.class);
        assertThatThrownBy(() -> ShcDeflateCompression.INSTANCE.decompress(new ByteArrayInputStream("garbage".getBytes(StandardCharsets.UTF_8))))
                .isInstanceOf(CompressionException.class)
                .hasMessageContaining("Unable to inflate the SMART Health Card payload");
    }

    @Test
    void rejectsTruncatedAndEmptyInputWithoutHanging() throws Exception {
        byte[] compressed = compress(CLAIMS);
        byte[] truncated = Arrays.copyOf(compressed, compressed.length / 2);

        assertTimeoutPreemptively(Duration.ofSeconds(5), () -> {
            assertThatThrownBy(() -> ShcDeflateCompression.inflate(truncated)).isInstanceOf(DataFormatException.class);
            assertThatThrownBy(() -> ShcDeflateCompression.inflate(new byte[0])).isInstanceOf(DataFormatException.class);
        });
    }

    @Test
    void signsAndReadsBackASmartHealthCardThroughJjwt() {
        String compact = Jwts.builder().content(CLAIMS).compressWith(ShcDeflateCompression.INSTANCE)
                .signWith(keyPair.getPrivate()).compact();

        String header = new String(Base64.getUrlDecoder().decode(compact.split("\\.")[0]), StandardCharsets.UTF_8);
        assertThat(header).contains("\"zip\":\"DEF\"");
        Object claims = Jwts.parser().verifyWith(keyPair.getPublic()).zip().add(ShcDeflateCompression.INSTANCE).and()
                .build().parseSignedClaims(compact).getPayload();
        assertThat(claims.toString()).contains("https://ehr.example/ehr");
    }

    @Test
    void stockJjwtCannotReadTheCardWhichIsWhyTheAlgorithmIsRegistered() {
        String compact = Jwts.builder().content(CLAIMS).compressWith(ShcDeflateCompression.INSTANCE)
                .signWith(keyPair.getPrivate()).compact();

        assertThatThrownBy(() -> Jwts.parser().verifyWith(keyPair.getPublic()).build().parseSignedClaims(compact))
                .isInstanceOf(CompressionException.class);
    }

    @Test
    void readsCardsThatJjwtCompressedWithZlib() {
        String compact = Jwts.builder().content(CLAIMS).compressWith(Jwts.ZIP.DEF).signWith(keyPair.getPrivate()).compact();

        Object claims = Jwts.parser().verifyWith(keyPair.getPublic()).zip().add(ShcDeflateCompression.INSTANCE).and()
                .build().parseSignedClaims(compact).getPayload();
        assertThat(claims.toString()).contains("https://ehr.example/ehr");
    }
}
