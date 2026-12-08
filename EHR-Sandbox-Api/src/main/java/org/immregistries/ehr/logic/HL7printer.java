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

import java.text.SimpleDateFormat;
import java.util.*;
/**
 * What every HL7v2 message the EHR prints shares: the MSH, PID, PD1 and NK1
 * segments, names, addresses, phone numbers and codes. Each message has its
 * own printer: VxuPrinter (VXU^V04), QbpPrinter (QBP^Q11, made from a VXU)
 * and SchoolMessagePrinter (a student's school class message, a Z22 VXU).
 */
public abstract class HL7printer {

    public static final String STATIC_SUB_SUB_SEPARATOR = "&";

    public static final String NEWBORN = "NB";
    public static final String BABY_BOY = "BABY BOY";
    public static final String BABY_GIRL = "BABY GIRL";
    public static final String BABY = "BABY";
    public static final String TEST = "TEST";
    public static final String IMMIGRANT = "IMMIGRANT";
    Logger logger = LoggerFactory.getLogger(HL7printer.class);

    @Autowired
    CodeMapManager codeMapManager;
    private SimpleDateFormat simpleDateFormat;

    protected String formatDate(Date date) {
        if (simpleDateFormat == null) {
            simpleDateFormat = new SimpleDateFormat("yyyyMMdd");
        }
        if (date == null) {
            return "";
        } else {
            return simpleDateFormat.format(date);
        }

    }


    public void printQueryNK1(StringBuilder sb, EhrPatient patient) {
        // https://hl7-definition.caristix.com/v2/HL7v2.5/Segments/NK1
        int count = 0;
        for (NextOfKinRelationship nextOfKinRelationship : patient.getNextOfKinRelationships()) {
            NextOfKin nextOfKin = nextOfKinRelationship.getNextOfKin();
            if (nextOfKin != null) {
                count++;
                sb.append("\r");
                sb.append("NK1");
//                NK1-1
                sb.append("|").append(count);
//                NK1-2
                sb.append("|")
                        .append(StringUtils.defaultIfBlank(nextOfKin.getNameLast(), ""))
                        .append("^")
                        .append(StringUtils.defaultIfBlank(nextOfKin.getNameFirst(), ""))
                        .append("^")
                        .append(StringUtils.defaultIfBlank(nextOfKin.getNameMiddle(), ""))
                        .append("^")
                        .append(StringUtils.defaultIfBlank(nextOfKin.getNameSuffix(), ""))
                        .append("^^^L");
//                NK1-3
                sb.append("|");
                printCode(sb, nextOfKinRelationship.getRelationshipKind(), CodesetType.PERSON_RELATIONSHIP, "HL70063");
//                NK1-4
//                Optional<EhrAddress> ehrAddress = nextOfKin.getAddresses().stream().findFirst();
                sb.append("|");
                nextOfKin.getAddresses().stream().findFirst().ifPresent(address -> printXAD(sb, address));
//                NK1-5
                sb.append("|");
                Optional<EhrPhoneNumber> ehrPhoneNumber = nextOfKin.getPhoneNumbers().stream().findFirst();
                if (ehrPhoneNumber.isPresent()) {
                    printXTN(sb, ehrPhoneNumber.get());
                    if (StringUtils.isNotBlank(nextOfKin.getEmail())) {
                        sb.append("~");
                    }
                }
//                NK1-5[2]
                if (StringUtils.isNotBlank(nextOfKin.getEmail())) {
                    printXtnEmail(sb, nextOfKin.getEmail());
                }
            }
        }
    }

    public void printQueryPID(StringBuilder sb, EhrPatient patient, int pidCount) {
        // PID
        sb.append("PID");
        // PID-1
        sb.append("|").append(pidCount);
        // PID-2
        sb.append("|");
        // PID-3
        sb.append("|");
        printPatientIdentifiers(sb, patient);
        // PID-4
        sb.append("|");
        // PID-5
        sb.append("|");
        {
            Iterator<EhrHumanName> iterator = patient.getNames().iterator();
            if (ProcessingFlavor.LEGALFIRST.isActive()) {
                iterator = patient.getNames().stream().sorted((a, b) -> {
                    if (!"L".equals(a.getNameType()) && !"L".equals(b.getNameType())) {
                        return 0;
                    } else if ("L".equals(a.getNameType()) || !"L".equals(b.getNameType())) {
                        return -1;
                    } else return 1;
                }).iterator();
            }


            while (iterator.hasNext()) {
                EhrHumanName ehrHumanName = iterator.next();
                printName(sb, ehrHumanName);
                if (iterator.hasNext()) {
                    sb.append("~");
                }
            }
        }

        // PID-6
        sb.append("|").append(patient.getMotherMaiden() == null ? "" : patient.getMotherMaiden()).append("^^^^^^M");
        // PID-7
        String dateOfBirth = patient.getBirthDate() == null ? "" : formatDate(patient.getBirthDate());
        sb.append("|").append(dateOfBirth);
        // PID-8
        {
            String sex = patient.getSex();
            if (!sex.equals("F") && !sex.equals("M") && !sex.equals("X")) {
                sex = "U";
            }
            sb.append("|").append(sex);
        }
        // PID-9
        sb.append("|");
        // PID-10
        sb.append("|");
        {
            Iterator<EhrRace> iterator = patient.getRaces().iterator();

            while (iterator.hasNext()) {
                printCode(sb, iterator.next().getValue(), CodesetType.PATIENT_RACE, "CDCREC");
                if (iterator.hasNext()) {
                    sb.append("~");
                }
            }
        }
        // PID-11
        sb.append("|");
        {
            Iterator<EhrAddress> iterator = patient.getAddresses().iterator();
            while (iterator.hasNext()) {
                printXAD(sb, iterator.next());
                if (iterator.hasNext()) {
                    sb.append("~");
                }
            }
        }
        // PID-12
        sb.append("|");
        // PID-13
        sb.append("|");
        {
//            if (StringUtils.isNotBlank(patient.getEmail())) {
//                if (!patient.getPhones().isEmpty()) {
//                    sb.append('~');
//                }
            printXtnEmail(sb, patient.getEmail());

//            }
            Iterator<EhrPhoneNumber> iterator = patient.getPhones().iterator();
            if (iterator.hasNext()) {
                sb.append("~");
            }
            while (iterator.hasNext()) {
                printXTN(sb, iterator.next());
                if (iterator.hasNext()) {
                    sb.append("~");
                }
            }
        }
        // PID-14
        sb.append("|");
        // PID-15
        sb.append("|");
        // PID-16
        sb.append("|");
        // PID-17
        sb.append("|");
        // PID-18
        sb.append("|");
        // PID-19
        sb.append("|");
        // PID-20
        sb.append("|");
        // PID-21
        sb.append("|");
        // PID-22
        sb.append("|");
        Code ethnicityCode = codeMapManager.getCodeMap().getCodeForCodeset(CodesetType.PATIENT_ETHNICITY, patient.getEthnicity());
        if (ethnicityCode != null) {
            printCode(sb, ethnicityCode, "CDCREC");
        }
        // PID-23
        sb.append("|");
        // PID-24
        sb.append("|");
        sb.append(StringUtils.defaultIfBlank(patient.getBirthFlag(), ""));
        // PID-25
        sb.append("|");
        sb.append(StringUtils.defaultIfBlank(patient.getBirthOrder(), ""));
        sb.append("\r");
    }


    /** PID-3: the patient's MR, else their EHR id. */
    protected void printPatientIdentifiers(StringBuilder sb, EhrPatient patient) {
        sb.append(mrnValue(patient)).append("^^^").append(mrnAssigner(patient)).append("^MR");
    }

    /** The value PID-3's MR repetition carries: the MR identifier's, else the EHR id. */
    protected static String mrnValue(EhrPatient patient) {
        EhrIdentifier mrn = patient.getMrnEhrIdentifier();
        return mrn != null ? mrn.getValue() : String.valueOf(patient.getId());
    }

    /** The assigning authority of PID-3's MR repetition: the MR identifier's system, else EHR. */
    protected static String mrnAssigner(EhrPatient patient) {
        EhrIdentifier mrn = patient.getMrnEhrIdentifier();
        return mrn != null ? StringUtils.defaultIfBlank(mrn.getSystem(), "") : "EHR";
    }

    public void createMSH(StringBuilder sb, String messageType, String profileId, Facility facility) {
        createMSH(sb, messageType, profileId, facility,
                Objects.nonNull(facility) ? StringUtils.defaultIfBlank(facility.getNameDisplay(), "") : null);
    }

    /** The MSH, with `msh22` as MSH-22 (none printed when null). */
    public void createMSH(StringBuilder sb, String messageType, String profileId, Facility facility, String msh22) {
        // TODO Check that this is accurate as previous implementation did not fit the MSH doc
        String sendingApp = "EHR Sandbox" + " v" + EhrApiApplication.VERSION;
        String sendingFacIdentifier;
        if (Objects.nonNull(facility)) {
            EhrIdentifier ehrIdentifier = IOrganizationMapper.facilityGetOneEhrIdentifier(facility);
            // TODO temps fix clarify segment structure and choose better identifier
            if (StringUtils.isAllBlank(ehrIdentifier.getAssignerReference(), ehrIdentifier.getType())) {
                sendingFacIdentifier = StringUtils.defaultIfBlank(ehrIdentifier.getValue(), "");
            } else {
                sendingFacIdentifier = StringUtils.defaultIfBlank(ehrIdentifier.getAssignerReference(), "") + "^"
                        + StringUtils.defaultIfBlank(ehrIdentifier.getValue(), "") + "^" +
                        StringUtils.defaultIfBlank(ehrIdentifier.getType(), "");
                //        "^" + identifier.getValue() + "^L,M,N";
            }


        } else {
            sendingFacIdentifier = "";
        }
        String receivingApp = "";
        String receivingFac = "";

        String sendingDateString;
        {
            SimpleDateFormat simpleDateFormat = new SimpleDateFormat("yyyyMMddhhmmssZ");
            sendingDateString = simpleDateFormat.format(new Date());
        }
        String uniqueId;
        {
            uniqueId = String.valueOf(System.currentTimeMillis()) + nextIncrement();
        }
        String production = "P";
        // build MSH TODO verify order
//      MSH.1 | MSH.2
        sb.append("MSH|^~\\&|");
//      MSH.3
        sb.append(sendingApp);
        sb.append("|");
//      MSH.4
        sb.append(sendingFacIdentifier);
        sb.append("|");
//      MSH.5
        sb.append(receivingApp);
        sb.append("|");
//      MSH.6
        sb.append(receivingFac);
        sb.append("|");
//      MSH.7
        sb.append(sendingDateString);
        sb.append("|");
//      MSH.8
        sb.append("|");
//      MSH.9
        sb.append(messageType);
        sb.append("|");
//      MSH.10
        sb.append(uniqueId);
        sb.append("|");
//      MSH.11
        sb.append(production);
        sb.append("|");
//      MSH.12
        sb.append("2.5.1|");
//      MSH.13
        sb.append("|");
//      MSH.14
        sb.append("|");
//      MSH.15
        sb.append("ER|");
//      MSH.16
        sb.append("AL|");
//      MSH.17
        sb.append("|");
//      MSH.18
        sb.append("|");
//      MSH.19
        sb.append("|");
//      MSH.20
        sb.append("|");
//      MSH.21
        sb.append(profileId).append("^CDCPHINVS");
        if (Objects.nonNull(msh22)) {
            sb.append("|");
//      MSH.22
            sb.append(msh22);
        }
        sb.append("\r");
    }


    public void printPD1(StringBuilder sb, EhrPatient patient, Facility facility) {
        sb.append("PD1");
        // PD1-1
        sb.append("|");
        // PD1-2
        sb.append("|");
        // PD1-3
        sb.append("|");
        // PD1-4
        sb.append("|");
        if (patient.getGeneralPractitioner() != null) {
            printXCN(sb, patient.getGeneralPractitioner(), facility);
        }
        // PD1-5
        sb.append("|");
        // PD1-6
        sb.append("|");
        // PD1-7
        sb.append("|");
        // PD1-8
        sb.append("|");
        // PD1-9
        sb.append("|");
        // PD1-10
        sb.append("|");
        // PD1-11
        if (patient.getPublicityIndicator() != null) {
            sb.append(patient.getPublicityIndicator());
        }
        sb.append("|");
        // PD1-12
        if (patient.getProtectionIndicator() != null) {
            sb.append(patient.getProtectionIndicator());
        }
        sb.append("|");
        // PD1-13
        if (patient.getProtectionIndicatorDate() != null) {
            sb.append(formatDate(patient.getProtectionIndicatorDate()));
        }
        sb.append("|");
        // PD1-14
        sb.append("|");
        // PD1-15
        sb.append("|");
        // PD1-16
        if (patient.getRegistryStatusIndicator() != null) {
            sb.append(patient.getRegistryStatusIndicator());
        }
        sb.append("|");
        // PD1-17
        if (patient.getRegistryStatusIndicatorDate() != null) {
            sb.append(formatDate(patient.getRegistryStatusIndicatorDate()));
        }
        sb.append("|");
        // PD1-18
        if (patient.getPublicityIndicatorDate() != null) {
            sb.append(formatDate(patient.getPublicityIndicatorDate()));
        }
        sb.append("|");
        // PD1-19
        sb.append("|");
        // PD1-20
        sb.append("|");
        // PD1-21
        sb.append("|");
    }

    // Extended Address
    protected void printXAD(StringBuilder sb, EhrAddress ehrAddress) {
        sb.append(ehrAddress.getAddressLine1()).append("^").append(ehrAddress.getAddressLine2()).append("^").append(ehrAddress.getAddressCity()).append("^").append(ehrAddress.getAddressState()).append("^").append(ehrAddress.getAddressZip()).append("^").append(ehrAddress.getAddressCountry()).append("^").append("P");
    }

    // Extended Telephone number
    protected void printXTN(StringBuilder sb, EhrPhoneNumber ehrPhoneNumber) {
        sb.append("^");
        sb.append(StringUtils.defaultIfBlank(ehrPhoneNumber.getUse(), ""));
        sb.append("^");
        sb.append(StringUtils.defaultIfBlank(ehrPhoneNumber.getType(), ""));
        sb.append("^^^");
        String number = ehrPhoneNumber.getNumber().replaceAll("[()\\s-]", "").strip();
        if (number.length() > 3) {
            sb.append(number, 0, 3).append("^").append(number.substring(3));
        }
    }

    // XTN for email
    protected void printXtnEmail(StringBuilder sb, String email) {
        sb.append("^NET^X.400^").append(StringUtils.defaultIfBlank(email, ""));
    }


    // Extended Clinician
    protected void printXCN(StringBuilder sb, Clinician clinician, Facility defaultAssigner) {
        if (clinician != null) {
            EhrIdentifier ehrIdentifier = clinician.getIdentifiers().stream().findFirst().orElse(new EhrIdentifier());
            sb.append(StringUtils.defaultIfBlank(ehrIdentifier.getValue(), "")).append("^");
            sb.append(StringUtils.defaultIfBlank(clinician.getNameLast(), "")).append("^");
            sb.append(StringUtils.defaultIfBlank(clinician.getNameFirst(), "")).append("^");
            sb.append(StringUtils.defaultIfBlank(clinician.getNameMiddle(), "")).append("^");
            sb.append(StringUtils.defaultIfBlank(clinician.getNameSuffix(), "")).append("^");
            sb.append(StringUtils.defaultIfBlank(clinician.getNamePrefix(), "")).append("^");
            sb.append(StringUtils.defaultIfBlank(clinician.getQualification(), "")).append("^");
            if (StringUtils.isNotBlank(ehrIdentifier.getAssignerReference())) {
                sb.append(ehrIdentifier.getAssignerReference());
            } else if (StringUtils.isNotBlank(ehrIdentifier.getSystem())) {
                sb.append(ehrIdentifier.getSystem());
            } else if (defaultAssigner != null) {
                sb.append(IOrganizationMapper.facilityGetOneEhrIdentifier(defaultAssigner).toV2HD(STATIC_SUB_SUB_SEPARATOR));
            }
        }
    }

    public void printCode(StringBuilder sb, Code code, String tableName) {
        if (code != null) {
            String label = StringUtils.defaultIfBlank(code.getLabel(), "").replaceAll("[\\t\\n\\r]+", " ");
            sb.append(code.getValue()).append("^").append(label).append("^").append(StringUtils.defaultIfBlank(tableName, ""));
        }
    }

    public void printCode(StringBuilder sb, String value, CodesetType codesetType, String tableName) {
        CodeMap codeMap = codeMapManager.getCodeMap();

        if (StringUtils.isNotBlank(value)) {
            Code code = codeMap.getCodeForCodeset(codesetType, value);
            if (code != null) {
                printCode(sb, code, tableName);
            } else {
                sb.append(value).append("^^").append(StringUtils.defaultIfBlank(tableName, ""));
            }
        }
    }

    protected static void printName(StringBuilder sb, String firstName, String middleName, String lastName) {
        sb.append(lastName).append("^").append(firstName).append("^").append(middleName).append("^^^^L");
    }

    protected static void printName(StringBuilder sb, EhrHumanName ehrHumanName) {
        if (ehrHumanName != null) {
            if (ProcessingFlavor.UPPERCASE.isActive()) {
                ehrHumanName.setNameLast(ehrHumanName.getNameLast().toUpperCase());
                ehrHumanName.setNameFirst(ehrHumanName.getNameFirst().toUpperCase());
                ehrHumanName.setNameMiddle(ehrHumanName.getNameMiddle().toUpperCase());
            }
            String nameType = ehrHumanName.getNameType();
//            if (ProcessingFlavor.LIGUAL.isActive()) {
//                nameType = "L";
//            } else
            if (ProcessingFlavor.BABYNAME.isActive()) {
                if (ehrHumanName.getNameFirst().toUpperCase().contains(BABY_BOY) ||
                        ehrHumanName.getNameFirst().toUpperCase().contains(BABY_GIRL) || ehrHumanName.getNameFirst().toUpperCase().equals(BABY)) {
                    nameType = NEWBORN;
                } else if (ehrHumanName.getNameFirst().toUpperCase().contains(TEST)) {
                    nameType = TEST;
                } else if (ehrHumanName.getNameFirst().toUpperCase().contains(IMMIGRANT)) {
                    nameType = IMMIGRANT;
                }
            }
            sb.append(ehrHumanName.getNameLast()).append("^")
                    .append(ehrHumanName.getNameFirst()).append("^")
                    .append(ehrHumanName.getNameMiddle()).append("^")
                    .append(ehrHumanName.getNameSuffix()).append("^")
                    .append(ehrHumanName.getNamePrefix()).append("^")
                    .append("^").append(nameType);
        }
    }

    private static Integer increment = 1;

    protected static int nextIncrement() {
        synchronized (increment) {
            if (increment < Integer.MAX_VALUE) {
                increment = increment + 1;
            } else {
                increment = 1;
            }
            return increment;
        }
    }
}
