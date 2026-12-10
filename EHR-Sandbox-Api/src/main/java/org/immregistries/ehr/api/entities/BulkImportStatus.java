package org.immregistries.ehr.api.entities;

import com.fasterxml.jackson.annotation.JsonIgnore;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

/**
 * A group's bulk import, as the EHR follows it: started (export asked), in
 * progress (the IIS preparing the files), done (the manifest in {@code result}),
 * failed ({@code error} says why; the EHR stopped asking), or cancelled (the
 * IIS accepted the export's DELETE).
 */
public class BulkImportStatus {

    public static final String STARTED = "Started";
    public static final String IN_PROGRESS = "In Progress";
    public static final String DONE = "done";
    public static final String FAILED = "failed";
    public static final String CANCELLED = "cancelled";

    private String status;
    private int lastAttemptCount;
    private long lastAttemptTime;
    /** The seconds the IIS asked to wait before the next check (Retry-After). */
    private long delay;
    private String result;
    private String checkUrl;
    private String error;
    /** The import's exchanges with the IIS, oldest first, at most EXCHANGE_LIMIT. */
    private List<BulkExchange> exchanges = new ArrayList<>();

    public static final int EXCHANGE_LIMIT = 100;

    public static BulkImportStatus success(String result) {
        return success(result, 0, null);
    }

    public static BulkImportStatus success(String result, int lastAttemptCount, String checkUrl) {
        BulkImportStatus bulkImportStatus = new BulkImportStatus();
        bulkImportStatus.setStatus(DONE);
        bulkImportStatus.setResult(result);
        bulkImportStatus.setLastAttemptCount(lastAttemptCount);
        bulkImportStatus.setLastAttemptTime(new Date().getTime());
        bulkImportStatus.setCheckUrl(checkUrl);
        return bulkImportStatus;
    }

    public static BulkImportStatus started(String checkUrl) {
        BulkImportStatus bulkImportStatus = new BulkImportStatus();
        bulkImportStatus.setStatus(STARTED);
        bulkImportStatus.setLastAttemptCount(0);
        bulkImportStatus.setLastAttemptTime(new Date().getTime());
        bulkImportStatus.setCheckUrl(checkUrl);
        return bulkImportStatus;
    }

    public static BulkImportStatus inProgress(int lastAttemptCount, String checkUrl) {
        BulkImportStatus bulkImportStatus = new BulkImportStatus();
        bulkImportStatus.setStatus(IN_PROGRESS);
        bulkImportStatus.setLastAttemptCount(lastAttemptCount);
        bulkImportStatus.setLastAttemptTime(new Date().getTime());
        bulkImportStatus.setCheckUrl(checkUrl);
        return bulkImportStatus;
    }

    /** No check url: the IIS refused the export itself. */
    public static BulkImportStatus failed(int lastAttemptCount, String checkUrl, String error) {
        BulkImportStatus bulkImportStatus = new BulkImportStatus();
        bulkImportStatus.setStatus(FAILED);
        bulkImportStatus.setLastAttemptCount(lastAttemptCount);
        bulkImportStatus.setLastAttemptTime(new Date().getTime());
        bulkImportStatus.setCheckUrl(checkUrl);
        bulkImportStatus.setError(error);
        return bulkImportStatus;
    }

    /** Carries an earlier status's exchanges over, then adds one (if any), keeping the last EXCHANGE_LIMIT. */
    public BulkImportStatus withExchanges(List<BulkExchange> earlier, BulkExchange added) {
        List<BulkExchange> all = new ArrayList<>(earlier == null ? List.of() : earlier);
        if (added != null) {
            all.add(added);
        }
        exchanges = new ArrayList<>(all.subList(Math.max(0, all.size() - EXCHANGE_LIMIT), all.size()));
        return this;
    }

    public static BulkImportStatus cancelled(int lastAttemptCount, String checkUrl) {
        BulkImportStatus bulkImportStatus = new BulkImportStatus();
        bulkImportStatus.setStatus(CANCELLED);
        bulkImportStatus.setLastAttemptCount(lastAttemptCount);
        bulkImportStatus.setLastAttemptTime(new Date().getTime());
        bulkImportStatus.setCheckUrl(checkUrl);
        return bulkImportStatus;
    }

    @JsonIgnore
    public boolean isInProgress() {
        return STARTED.equals(status) || IN_PROGRESS.equals(status);
    }

    public BulkImportStatus() {

    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public int getLastAttemptCount() {
        return lastAttemptCount;
    }

    public void setLastAttemptCount(int lastAttemptCount) {
        this.lastAttemptCount = lastAttemptCount;
    }

    public long getLastAttemptTime() {
        return lastAttemptTime;
    }

    public void setLastAttemptTime(long lastAttemptTime) {
        this.lastAttemptTime = lastAttemptTime;
    }

    public String getResult() {
        return result;
    }

    public void setResult(String result) {
        this.result = result;
    }

    public String getCheckUrl() {
        return checkUrl;
    }

    public void setCheckUrl(String checkUrl) {
        this.checkUrl = checkUrl;
    }

    public long getDelay() {
        return delay;
    }

    public void setDelay(long delay) {
        this.delay = delay;
    }

    public List<BulkExchange> getExchanges() {
        return exchanges;
    }

    public void setExchanges(List<BulkExchange> exchanges) {
        this.exchanges = exchanges;
    }

    public String getError() {
        return error;
    }

    public void setError(String error) {
        this.error = error;
    }
}
