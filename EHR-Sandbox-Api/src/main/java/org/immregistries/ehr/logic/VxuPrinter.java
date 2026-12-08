package org.immregistries.ehr.logic;


import org.apache.commons.lang3.StringUtils;
import org.immregistries.codebase.client.CodeMap;
import org.immregistries.codebase.client.generated.Code;
import org.immregistries.codebase.client.reference.CodesetType;
import org.immregistries.ehr.CodeMapManager;
import org.immregistries.ehr.EhrApiApplication;
import org.immregistries.ehr.api.ProcessingFlavor;
import org.immregistries.ehr.api.entities.*;
import org.immregistries.ehr.api.entities.embedabbles.*;
import org.immregistries.ehr.logic.mapping.interfaces.IOrganizationMapper;
import org.immregistries.smm.tester.manager.query.QueryConverter;
import org.immregistries.smm.tester.manager.query.QueryType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.text.SimpleDateFormat;
import java.util.*;
/** Prints a patient's VXU^V04 (profile Z22) with the given vaccinations, each as ORC, RXA, RXR and OBX segments. */
@Service
public class VxuPrinter extends HL7printer {

    public String buildVxu(Facility facility, EhrPatient patient, Set<VaccinationEvent> vaccinationEvents) {
        StringBuilder sb = new StringBuilder();
        CodeMap codeMap = codeMapManager.getCodeMap();
        createMSH(sb, "VXU^V04^VXU_V04", "Z22", facility);
        printQueryPID(sb, patient, 1);
        printPD1(sb, patient, facility);
        printQueryNK1(sb, patient);

        int obxSetId = 0;
        int obsSubId = 0;
        if (vaccinationEvents != null) {
            for (VaccinationEvent vaccinationEvent : vaccinationEvents) {
                Vaccine vaccine = vaccinationEvent.getVaccine();
//            Code cvxCode = codeMap.getCodeForCodeset(CodesetType.VACCINATION_CVX_CODE, vaccine.getVaccineCvxCode());
//            if (cvxCode != null)) { // TODO maybe remove condition or set with Flavor
                sb.append("\n");
                printORC(sb, facility, vaccinationEvent);
                sb.append("RXA");
                // RXA-1
                sb.append("|0");
                // RXA-2
                sb.append("|1");
                // RXA-3
                sb.append("|").append(formatDate(vaccine.getAdministeredDate()));
                // RXA-4
                sb.append("|");
                // RXA-5
                sb.append("|");
                printCode(sb, vaccine.getVaccineCvxCode(), CodesetType.VACCINATION_CVX_CODE, "CVX");
                if (StringUtils.isNotBlank(vaccine.getVaccineNdcCode())) {
                    Code ndcCode = codeMap.getCodeForCodeset(CodesetType.VACCINATION_NDC_CODE, vaccine.getVaccineNdcCode());
                    if (ndcCode != null) {
                        sb.append("~");
                        printCode(sb, ndcCode, "NDC");
                    }
                }
                // RXA-6
                sb.append("|");
                sb.append(StringUtils.defaultIfBlank(vaccine.getAdministeredAmount(), ""));
                // RXA-7
                sb.append("|");
                if (StringUtils.isNotBlank(vaccine.getAdministeredAmount())) {
                    sb.append("mL^milliliters^UCUM");
                }
                // RXA-8
                sb.append("|");
                // RXA-9
                sb.append("|");
                {
                    Code informationCode = null;
                    if (vaccine.getInformationSource() != null) {
                        informationCode = codeMap.getCodeForCodeset(CodesetType.VACCINATION_INFORMATION_SOURCE, vaccine.getInformationSource());
                    }
                    if (informationCode != null) {
                        printCode(sb, informationCode, "NIP001");
                    }
                }
                // RXA-10
                sb.append("|");
                printXCN(sb, vaccinationEvent.getAdministeringClinician(), facility);
                // RXA-11
                sb.append("|");
                sb.append("^^^");
                // RXA-12
                sb.append("|");
                // RXA-13
                sb.append("|");
                // RXA-14
                sb.append("|");
                // RXA-15
                sb.append("|");
                if (vaccine.getLotNumber() != null) {
                    sb.append(vaccine.getLotNumber());
                }
                // RXA-16
                sb.append("|");
                if (vaccine.getExpirationDate() != null) {
                    sb.append(formatDate(vaccine.getExpirationDate()));
                }
                // RXA-17
                sb.append("|");
                printCode(sb, vaccine.getVaccineMvxCode(), CodesetType.VACCINATION_MANUFACTURER_CODE, "MVX");
                // RXA-18
                sb.append("|");
                printCode(sb, vaccine.getRefusalReasonCode(), CodesetType.VACCINATION_REFUSAL, "NIP002");
                // RXA-19
                sb.append("|");
                // RXA-20
                sb.append("|");
                String completionStatus = vaccine.getCompletionStatus();
                if (StringUtils.isBlank(completionStatus)) {
                    completionStatus = "CP";
                }
                printCode(sb, completionStatus, CodesetType.VACCINATION_COMPLETION, "HL70322");

                // RXA-21
                String actionCode = vaccine.getActionCode();
                sb.append("|");
                if (StringUtils.isBlank(actionCode)) {
                    actionCode = "A";
                }
                sb.append(actionCode);
                sb.append("\r");
                if (StringUtils.isNotBlank(vaccine.getBodyRoute())) {
                    sb.append("RXR");
                    // RXR-1
                    sb.append("|");
                    printCode(sb, vaccine.getBodyRoute(), CodesetType.BODY_ROUTE, "NCIT");
                    // RXR-2
                    sb.append("|");
                    printCode(sb, vaccine.getBodySite(), CodesetType.BODY_SITE, "HL70163");
                    sb.append("\r");
                }

                obsSubId++;
                if (!StringUtils.isAllBlank(vaccine.getFinancialStatus(), patient.getFinancialStatus())) {
                    obxSetId++;
                    String loinc = "64994-7";
                    String loincLabel = "Eligibility Status";
                    String valueTable = "HL70064";
                    String value;
                    String method;
                    if (StringUtils.isNotBlank(vaccine.getFinancialStatus())) {
                        value = vaccine.getFinancialStatus();
                        method = "VXC40^Eligibility captured at the immunization level^CDCPHINVS";
                    } else {
                        value = patient.getFinancialStatus();
                        method = "VXC41^Eligibility captured at the visit level^CDCPHINVS";
                    }
                    printObx(sb, obxSetId, obsSubId, vaccine.getUpdatedDate(), loinc, loincLabel, value, CodesetType.FINANCIAL_STATUS_CODE, valueTable, method);
                }

                if (StringUtils.isNotBlank(vaccine.getFundingSource())) {
                    obxSetId++;
                    obsSubId++;
                    String loinc = "30963-3";
                    String loincLabel = "Vaccine funding source";
                    String valueTable = "CDCPHINVS";
                    String value = vaccine.getFundingSource();
                    printObx(sb, obxSetId, obsSubId, null, loinc, loincLabel, value, CodesetType.FINANCIAL_STATUS_CODE, valueTable, "");
                }

                obsSubId++;
                // page 24 https://www.cdc.gov/vaccines/programs/iis/technical-guidance/downloads/hl7-clarification-r6.pdf
                if (StringUtils.isNotBlank(vaccine.getInformationStatement())) {
                    obxSetId++;
                    String loinc = "69764-9";
                    String loincLabel = "Document Type";
                    String value = vaccine.getInformationStatement();
                    String valueTable = "cdcgs1vis";
                    printObx(sb, obxSetId, obsSubId, vaccine.getUpdatedDate(), loinc, loincLabel, value, CodesetType.VACCINATION_VIS_DOC_TYPE, valueTable, "");
                } else {
                    if (StringUtils.isNotBlank(vaccine.getInformationStatementCvx())) {
                        obxSetId++;
                        String loinc = "30956-7";
                        String loincLabel = "Vaccine type";
                        String value = vaccine.getInformationStatementCvx();
                        String valueTable = "CVX";
                        printObx(sb, obxSetId, obsSubId, vaccine.getUpdatedDate(), loinc, loincLabel, value, CodesetType.VACCINATION_CVX_CODE, valueTable, "");
                    }
                }
                if (vaccine.getInformationStatementPublishedDate() != null) {
                    obxSetId++;
                    String loinc = "29768-9";
                    String loincLabel = "Date Vaccine Information Statement Published";
                    Date date = vaccine.getInformationStatementPublishedDate();
                    printObx(sb, obxSetId, obsSubId, vaccine.getUpdatedDate(), loinc, loincLabel, date);
                }

                if (vaccine.getInformationStatementPresentedDate() != null) {
                    obxSetId++;
                    String loinc = "29769-7";
                    String loincLabel = "Date Vaccine Information Statement Presented";
                    Date date = vaccine.getInformationStatementPresentedDate();
                    printObx(sb, obxSetId, obsSubId, vaccine.getUpdatedDate(), loinc, loincLabel, date);
                }
//            }
            }
        }
        return sb.toString();
    }

    public void printObx(StringBuilder sb, int obxSetId, int obsSubId, Date observationDate, String loinc,
                         String loincLabel, Date date) {
        if (date != null) {
            sb.append("OBX");
            // OBX-1
            sb.append("|");
            sb.append(obxSetId);
            // OBX-2
            sb.append("|DT");
            // OBX-3
            sb.append("|");
            sb.append(loinc).append("^").append(loincLabel).append("^LN");
            // OBX-4
            sb.append("|");
            sb.append(obsSubId);
            // OBX-5
            sb.append("|");
            sb.append(formatDate(date));
            // OBX-6
            sb.append("|");
            // OBX-7
            sb.append("|");
            // OBX-8
            sb.append("|");
            // OBX-9
            sb.append("|");
            // OBX-10
            sb.append("|");
            // OBX-11
            sb.append("|");
            sb.append("F");
            sb.append("|||");
            sb.append(formatDate(observationDate));
            sb.append("\r");
        }
    }

    public void printObx(StringBuilder sb, int obxSetId, int obsSubId, Date observationDate, String loinc, String loincLabel, String value, CodesetType codesetType, String valueTable, String method) {
        CodeMap codeMap = codeMapManager.getCodeMap();

        String valueLabel = "";
        Code code = codeMap.getCodeForCodeset(codesetType, value);
        if (code != null) {
            valueLabel = StringUtils.defaultIfBlank(code.getLabel(), "").replaceAll("[\\t\\n\\r]+", " ");
        }
        printObx(sb, obxSetId, obsSubId, observationDate, loinc, loincLabel, value, valueLabel, valueTable, method);
    }

    public void printObx(StringBuilder sb, int obxSetId, int obsSubId, Date observationDate, String loinc,
                         String loincLabel, String value, String valueLabel, String valueTable, String method) {
        sb.append("OBX");
        // OBX-1
        sb.append("|");
        sb.append(obxSetId);
        // OBX-2
        sb.append("|");
        sb.append("CE");
        // OBX-3
        sb.append("|");
        sb.append(loinc).append("^").append(loincLabel).append("^LN");
        // OBX-4
        sb.append("|");
        sb.append(obsSubId);
        // OBX-5
        sb.append("|");
        sb.append(value).append("^").append(valueLabel).append("^").append(valueTable);
        // OBX-6
        sb.append("|");
        // OBX-7
        sb.append("|");
        // OBX-8
        sb.append("|");
        // OBX-9
        sb.append("|");
        // OBX-10
        sb.append("|");
        // OBX-11
        sb.append("|");
        sb.append("F");
        // OBX-12
        sb.append("|");
        // OBX-13
        sb.append("|");
        // OBX-14
        sb.append("|");
        sb.append(formatDate(observationDate));
        // OBX-15
        sb.append("|");
        // OBX-16
        sb.append("|");
        // OBX-17
        sb.append("|");
        sb.append(StringUtils.defaultIfBlank(method, ""));
        sb.append("\r");
    }

    public void printORC(StringBuilder sb, Facility facility, VaccinationEvent vaccinationEvent) {
        sb.append("ORC");
        sb.append("|");
        // ORC-1
        sb.append("RE");
        sb.append("|");
        // ORC-2
        sb.append(vaccinationEvent.getId()).append("^IIS");
        sb.append("|"); // TODO verify
        // ORC-3

        if (facility != null) {
            sb.append(facility.getId()).append("^").append(facility.getNameDisplay());
        }
        sb.append("|");
        // ORC-4

        sb.append("|");
        // ORC-5

        sb.append("|");
        // ORC-6

        sb.append("|");
        // ORC-7

        sb.append("|");
        // ORC-8

        sb.append("|");
        // ORC-9
        sb.append("|");
        // ORC-10
        printXCN(sb, vaccinationEvent.getEnteringClinician(), facility);
        sb.append("|");
        // ORC-11

        sb.append("|");
        // ORC-12
        printXCN(sb, vaccinationEvent.getOrderingClinician(), facility);
        sb.append("\r");
    }

    public void printObx(StringBuilder sb, int obxSetId, int obsSubId,
                         Observation ob) {
        sb.append("OBX");
        // OBX-1
        sb.append("|");
        sb.append(obxSetId);
        // OBX-2
        sb.append("|");
        sb.append(ob.getValueType());
        // OBX-3
        sb.append("|");
        sb.append(ob.getIdentifierCode()).append("^").append(ob.getIdentifierLabel()).append("^").append(ob.getIdentifierTable());
        // OBX-4
        sb.append("|");
        sb.append(obsSubId);
        // OBX-5
        sb.append("|");
        if (ob.getValueTable().equals("")) {
            sb.append(ob.getValueCode());
        } else {
            sb.append(ob.getValueCode()).append("^").append(ob.getValueLabel()).append("^").append(ob.getValueTable());
        }
        // OBX-6
        sb.append("|");
        if (ob.getUnitsTable().equals("")) {
            sb.append(ob.getUnitsCode());
        } else {
            sb.append(ob.getUnitsCode()).append("^").append(ob.getUnitsLabel()).append("^").append(ob.getUnitsTable());
        }
        // OBX-7
        sb.append("|");
        // OBX-8
        sb.append("|");
        // OBX-9
        sb.append("|");
        // OBX-10
        sb.append("|");
        // OBX-11
        sb.append("|");
        sb.append(ob.getResultStatus());
        // OBX-12
        sb.append("|");
        // OBX-13
        sb.append("|");
        // OBX-14
        sb.append("|");
        if (ob.getObservationDate() != null) {
            sb.append(formatDate(ob.getObservationDate()));
        }
        // OBX-15
        sb.append("|");
        // OBX-16
        sb.append("|");
        // OBX-17
        sb.append("|");
        if (ob.getMethodTable().equals("")) {
            sb.append(ob.getMethodCode());
        } else {
            sb.append(ob.getMethodCode()).append("^").append(ob.getMethodLabel()).append("^").append(ob.getMethodTable());
        }
        sb.append("\r");
    }
}
