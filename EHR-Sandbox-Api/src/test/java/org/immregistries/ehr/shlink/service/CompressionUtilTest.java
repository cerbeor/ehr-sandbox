package org.immregistries.ehr.shlink.service;

import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Arrays;
import java.util.zip.DataFormatException;
import java.util.zip.DeflaterOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

class CompressionUtilTest {

    private static final byte[] TEXT = "{\"resourceType\":\"Patient\",\"name\":[{\"family\":\"Check\"}]}".repeat(20)
            .getBytes(StandardCharsets.UTF_8);

    @Test
    void rawDeflateRoundTrips() throws Exception {
        assertThat(CompressionUtil.inflate(CompressionUtil.deflate(TEXT))).isEqualTo(TEXT);
    }

    @Test
    void inflatesZlibWrappedDataWhenAskedTo() throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (DeflaterOutputStream zlib = new DeflaterOutputStream(out)) {
            zlib.write(TEXT);
        }

        assertThat(CompressionUtil.inflate(out.toByteArray(), false)).isEqualTo(TEXT);
        assertThatThrownBy(() -> CompressionUtil.inflate(out.toByteArray())).isInstanceOf(DataFormatException.class);
    }

    @Test
    void throwsOnTruncatedDataInsteadOfLoopingForever() {
        byte[] compressed = CompressionUtil.deflate(TEXT);
        byte[] truncated = Arrays.copyOf(compressed, compressed.length - 3);

        assertTimeoutPreemptively(Duration.ofSeconds(5), () ->
                assertThatThrownBy(() -> CompressionUtil.inflate(truncated))
                        .isInstanceOf(DataFormatException.class)
                        .hasMessageContaining("Truncated"));
    }
}
