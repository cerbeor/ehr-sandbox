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
/**
 * Prints a patient's QBP^Q11 query: the patient's VXU, without vaccinations,
 * converted by the SMM QueryConverter (Z44 when that flavor is active, else Z34).
 */
@Service
public class QbpPrinter extends HL7printer {

    @Autowired
    VxuPrinter vxuPrinter;

    public String buildQbp(Facility facility, EhrPatient patient) {
        QueryConverter queryConverter;
        if (ProcessingFlavor.Z44.isActive()) {
            queryConverter = QueryConverter.getQueryConverter(QueryType.QBP_Z44);
        } else {
            queryConverter = QueryConverter.getQueryConverter(QueryType.QBP_Z34);
        }
        String vxu = vxuPrinter.buildVxu(facility, patient, null);
        return queryConverter.convert(vxu);
    }
}
