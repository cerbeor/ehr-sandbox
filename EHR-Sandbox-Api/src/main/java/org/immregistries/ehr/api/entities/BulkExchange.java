package org.immregistries.ehr.api.entities;

import java.util.Date;

/**
 * One exchange of a bulk import with the IIS (the export request, a status
 * check), or a step the EHR took on its own (no method: stopping, for one).
 */
public class BulkExchange {

    /** The most of an answer's body kept. */
    public static final int BODY_LIMIT = 2000;

    private long time;
    private String method;
    private String url;
    /** The IIS's HTTP code, 0 when it gave no answer. */
    private int status;
    private long durationMs;
    private String summary;
    /** The start of an error answer (often an OperationOutcome). */
    private String body;
    /** Asked from the importer (Ask the IIS now / again), not by the EHR's thread. */
    private boolean asked;

    public static BulkExchange request(String method, String url, long startedAt, int status, String summary, String body, boolean asked) {
        BulkExchange exchange = new BulkExchange();
        exchange.setTime(startedAt);
        exchange.setMethod(method);
        exchange.setUrl(url);
        exchange.setStatus(status);
        exchange.setDurationMs(Math.max(0, new Date().getTime() - startedAt));
        exchange.setSummary(summary);
        exchange.setBody(body == null || body.length() <= BODY_LIMIT ? body : body.substring(0, BODY_LIMIT) + "…");
        exchange.setAsked(asked);
        return exchange;
    }

    public static BulkExchange ehrNote(String summary) {
        BulkExchange exchange = new BulkExchange();
        exchange.setTime(new Date().getTime());
        exchange.setSummary(summary);
        return exchange;
    }

    public long getTime() {
        return time;
    }

    public void setTime(long time) {
        this.time = time;
    }

    public String getMethod() {
        return method;
    }

    public void setMethod(String method) {
        this.method = method;
    }

    public String getUrl() {
        return url;
    }

    public void setUrl(String url) {
        this.url = url;
    }

    public int getStatus() {
        return status;
    }

    public void setStatus(int status) {
        this.status = status;
    }

    public long getDurationMs() {
        return durationMs;
    }

    public void setDurationMs(long durationMs) {
        this.durationMs = durationMs;
    }

    public String getSummary() {
        return summary;
    }

    public void setSummary(String summary) {
        this.summary = summary;
    }

    public String getBody() {
        return body;
    }

    public void setBody(String body) {
        this.body = body;
    }

    public boolean isAsked() {
        return asked;
    }

    public void setAsked(boolean asked) {
        this.asked = asked;
    }
}
