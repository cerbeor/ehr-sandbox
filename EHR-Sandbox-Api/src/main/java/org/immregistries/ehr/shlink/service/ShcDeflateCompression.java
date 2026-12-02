package org.immregistries.ehr.shlink.service;

import io.jsonwebtoken.CompressionException;
import io.jsonwebtoken.io.CompressionAlgorithm;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.zip.DataFormatException;
import java.util.zip.Deflater;
import java.util.zip.DeflaterOutputStream;

/**
 * The {@code "zip": "DEF"} compression of SMART Health Cards: raw DEFLATE
 * (RFC 1951, no zlib header or checksum). jjwt's own {@code Jwts.ZIP.DEF}
 * writes and expects zlib-wrapped data, so it can neither make a compliant
 * card nor read one. Use {@code Jwts.builder().compressWith(INSTANCE)} and
 * {@code Jwts.parser().zip().add(INSTANCE).and()} (it replaces the built-in
 * "DEF").
 * <p>
 * Reading also accepts zlib-wrapped payloads, as jjwt writes them (e.g. the
 * IIS Sandbox's cards).
 */
public final class ShcDeflateCompression implements CompressionAlgorithm {

    public static final ShcDeflateCompression INSTANCE = new ShcDeflateCompression();

    private ShcDeflateCompression() {
    }

    @Override
    public String getId() {
        return "DEF";
    }

    @Override
    public OutputStream compress(OutputStream out) {
        Deflater deflater = new Deflater(Deflater.BEST_COMPRESSION, true);
        return new DeflaterOutputStream(out, deflater) {
            @Override
            public void close() throws IOException {
                try {
                    super.close();
                } finally {
                    deflater.end();
                }
            }
        };
    }

    @Override
    public InputStream decompress(InputStream in) {
        try {
            return new ByteArrayInputStream(inflate(in.readAllBytes()));
        } catch (IOException | DataFormatException e) {
            throw new CompressionException("Unable to inflate the SMART Health Card payload: " + e.getMessage(), e);
        }
    }

    /**
     * Raw DEFLATE first (the SMART Health Cards format), then zlib-wrapped.
     *
     * @throws DataFormatException with the raw DEFLATE error when neither works
     */
    public static byte[] inflate(byte[] compressed) throws DataFormatException {
        try {
            return CompressionUtil.inflate(compressed);
        } catch (DataFormatException raw) {
            try {
                return CompressionUtil.inflate(compressed, false);
            } catch (DataFormatException zlib) {
                throw raw;
            }
        }
    }
}
