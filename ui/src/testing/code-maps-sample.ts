/**
 * Trimmed copy of a real `GET /ehr/code_maps` response (Gson, served as
 * text/plain), taken from a running backend on 2026-12-02: every codeset with
 * its first two visible codes and first deprecated one, fields verbatim. The
 * other top-level keys (`productMap` contents, `dtf`, `base`) are dropped.
 *
 * Note the `null` codeset: CDC_PHIN_VADS and CONTRAINDICATION_OR_PRECATION are
 * in Compiled.xml but not in codebase-client's CodesetType enum, so Gson files
 * them under `null` and only one survives. EHR cannot serve them by name.
 *
 * Regenerate: curl -s localhost:4200/ehr/code_maps > code_maps.json, then
 * python3 ui/scripts/make-code-maps-sample.py code_maps.json ui/src/testing/code-maps-sample.ts
 */
export const CODE_MAPS_SAMPLE: object = {
  "codeBaseMap": {
    "ACKNOWLEDGEMENT_TYPE": {
      "SU": {
        "value": "SU",
        "label": "Successful completion only",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "NE": {
        "value": "NE",
        "label": "Never",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "ADDRESS_TYPE": {
      "B": {
        "value": "B",
        "label": "Firm/Business",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "C": {
        "value": "C",
        "label": "Current or temporary",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "ADMINISTRATION_UNIT": {
      "mL": {
        "value": "mL",
        "label": "Milliliter",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "CC": {
        "value": "CC",
        "label": "Cubic centimeter (ml)",
        "description": "",
        "codeStatus": {
          "status": "Deprecated"
        }
      }
    },
    "BIRTH_ORDER": {
      "1": {
        "value": "1",
        "label": "First",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "2": {
        "value": "2",
        "label": "Second",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "BODY_ROUTE": {
      "OTH": {
        "value": "OTH",
        "label": "Other/Miscellaneous",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "IM": {
        "value": "IM",
        "label": "Intramuscular",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "DTaP",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "Hib",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "HepA-Child",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "HepA-Adult",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "HepB-Child",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "HepB-Adult",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "HPV",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "IIV-RIV-infant",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "IIV-RIV",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "MCV4",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "MenB",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "PCV",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "PPSV",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "IPV",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "DTap-HepB-IPV-combo",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "DTap-IPV-Hib-combo",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "DTap-IPV-combo",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "Hib-HepB-combo",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "Hib-MenCY-combo",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "HepA-HepB-combo",
              "codeset": "INJECTION_GUIDANCE"
            }
          ]
        }
      },
      "IN": {
        "value": "IN",
        "label": "Intranasal",
        "description": "",
        "codeStatus": {
          "status": "Deprecated"
        },
        "reference": {
          "linkTo": [
            {
              "value": "LAIV",
              "codeset": "INJECTION_GUIDANCE"
            }
          ]
        }
      }
    },
    "BODY_SITE": {
      "LN": {
        "value": "LN",
        "label": "Left Nares",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "MO": {
        "value": "MO",
        "label": "Mouth",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "EVIDENCE_OF_IMMUNITY": {
      "398102009": {
        "value": "398102009",
        "label": "History of polio infection",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "14168008": {
        "value": "14168008",
        "label": "History of rabies infection",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "24": {
        "value": "24",
        "label": "History of dephteria infection",
        "description": "",
        "codeStatus": {
          "status": "Deprecated"
        }
      }
    },
    "FACILITY_TYPE": {
      "PRI": {
        "value": "PRI",
        "label": "Private",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "PUB": {
        "value": "PUB",
        "label": "Public",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "PUBLIC": {
        "value": "PUBLIC",
        "label": "Public",
        "description": "",
        "codeStatus": {
          "status": "Deprecated"
        }
      }
    },
    "FINANCIAL_STATUS_CODE": {
      "OR01": {
        "value": "OR01",
        "label": "S - Special Projects",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "MIA08": {
        "value": "MIA08",
        "label": "Private Stock Vaccine -Other Public Purchase",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "FINANCIAL_STATUS_OBS_METHOD": {
      "VXC40": {
        "value": "VXC40",
        "label": "Eligibility captured at the immunization level",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "VXC41": {
        "value": "VXC41",
        "label": "Eligibility captured at the visit level",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "FORECAST_IMMUNIZATION_SCHEDULE": {
      "VXC16": {
        "value": "VXC16",
        "label": "ACIP Schedule",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "FORECAST_REASON": {},
    "FORECAST_SERIES_STATUS": {},
    "HL7_CODING_SYSTEM": {
      "HL70190": {
        "value": "HL70190",
        "label": "Address type",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "HL70516": {
        "value": "HL70516",
        "label": "Error Severity",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "HL70292": {
        "value": "HL70292",
        "label": "Codes for Vaccines administered",
        "description": "",
        "codeStatus": {
          "status": "Deprecated"
        }
      }
    },
    "HL7_VALUE_TYPE": {
      "XCN": {
        "value": "XCN",
        "label": "Extended Composite Name And Number For Persons",
        "description": "",
        "codeStatus": {
          "status": "Ignored"
        }
      },
      "TX": {
        "value": "TX",
        "label": "Text Data (Display)",
        "description": "",
        "codeStatus": {
          "status": "Ignored"
        }
      }
    },
    "ID_ASSIGNING_AUTHORITY": {},
    "ID_TYPE_CODE": {
      "XX": {
        "value": "XX",
        "label": "Organization identifier",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "PRC": {
        "value": "PRC",
        "label": "Permanent Resident Card Number",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "INJECTION_AMOUNT": {
      "0.1": {
        "value": "0.1",
        "label": "0.1mL",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "IIV",
              "codeset": "INJECTION_GUIDANCE"
            }
          ]
        }
      },
      "1.0": {
        "value": "1.0",
        "label": "1.0mL",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "HepA-Adult",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "HepB-Adult",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "RV-RX",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "HepA-HepB-combo",
              "codeset": "INJECTION_GUIDANCE"
            }
          ]
        }
      }
    },
    "INJECTION_GUIDANCE": {
      "LAIV": {
        "value": "LAIV",
        "label": "Influenza, live attenuated",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "0.2",
              "codeset": "INJECTION_AMOUNT"
            },
            {
              "value": "IN",
              "codeset": "BODY_ROUTE"
            }
          ]
        }
      },
      "PCV": {
        "value": "PCV",
        "label": "Pneumococcal conjugate",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "0.5",
              "codeset": "INJECTION_AMOUNT"
            },
            {
              "value": "IM",
              "codeset": "BODY_ROUTE"
            }
          ]
        }
      }
    },
    "INJECTION_GUIDANCE_SITE": {
      "IM-Adult": {
        "value": "IM-Adult",
        "label": "Subcutaneous Injection for Adults 19 years or older",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "HepB-Adult",
              "codeset": "INJECTION_GUIDANCE"
            },
            {
              "value": "LT",
              "codeset": "BODY_SITE"
            },
            {
              "value": "RT",
              "codeset": "BODY_SITE"
            }
          ]
        },
        "useAge": {
          "notBeforeMonth": 228,
          "notAfterMonth": 0
        }
      },
      "Subcut": {
        "value": "Subcut",
        "label": "Subcutaneous Injection for Children 12 mos or older, adolescents, and adults",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "MMR",
              "codeset": "INJECTION_GUIDANCE"
            }
          ]
        },
        "useAge": {
          "notBeforeMonth": 144,
          "notAfterMonth": 0
        }
      }
    },
    "MESSAGE_PROCESSING_ID": {
      "P": {
        "value": "P",
        "label": "Production",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "D": {
        "value": "D",
        "label": "Debug",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "MESSAGE_PROFILE_ID": {},
    "OBSERVATION_IDENTIFIER": {
      "30944-3": {
        "value": "30944-3",
        "label": "Vaccination temporary contraindication/precaution expiration date",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "29769-7": {
        "value": "29769-7",
        "label": "Date Vaccine Information Statement Presented",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "PATIENT_CLASS": {
      "R": {
        "value": "R",
        "label": "Recurring",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "PATIENT_ETHNICITY": {
      "2135-2": {
        "value": "2135-2",
        "label": "Hispanic or Latino",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "2186-5": {
        "value": "2186-5",
        "label": "not Hispanic or Latino",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "U": {
        "value": "U",
        "label": "Unknown",
        "description": "",
        "codeStatus": {
          "status": "Deprecated"
        }
      }
    },
    "PATIENT_ID": {},
    "PATIENT_PROTECTION": {
      "Y": {
        "value": "Y",
        "label": "Yes",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "N": {
        "value": "N",
        "label": "No",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "PATIENT_PUBLICITY": {
      "11": {
        "value": "11",
        "label": "Recall to provider",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "01": {
        "value": "01",
        "label": "No reminder/recall",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "PATIENT_RACE": {
      "2039-6": {
        "value": "2039-6",
        "label": "Japanese",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "2034-7": {
        "value": "2034-7",
        "label": "Chinese",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "A": {
        "value": "A",
        "label": "Asian or Pacific Islander",
        "description": "",
        "codeStatus": {
          "status": "Deprecated"
        }
      }
    },
    "PATIENT_SEX": {
      "U": {
        "value": "U",
        "label": "Unknown/undifferentiated",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "F": {
        "value": "F",
        "label": "Female",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "PERSON_LANGUAGE": {
      "Km": {
        "value": "Km",
        "label": "Cambodian (Khmer)",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "OTH": {
        "value": "OTH",
        "label": "Other",
        "description": "",
        "codeStatus": {
          "status": "Invalid"
        }
      },
      "de": {
        "value": "de",
        "label": "German",
        "description": "",
        "codeStatus": {
          "status": "Deprecated"
        }
      }
    },
    "PERSON_NAME_TYPE": {
      "P": {
        "value": "P",
        "label": "Name of partner/spouse",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "A": {
        "value": "A",
        "label": "Alias name",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "PERSON_RELATIONSHIP": {
      "MTH": {
        "value": "MTH",
        "label": "Mother",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "PAR": {
        "value": "PAR",
        "label": "Parent",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "PHYSICIAN_NUMBER": {},
    "POTENTIAL_ISSUE": {
      "DQA0105": {
        "value": "DQA0105",
        "label": "Patient address state is deprecated",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "DQA0226": {
        "value": "DQA0226",
        "label": "Patient VFC status is ignored",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "REGISTRY_STATUS": {
      "P": {
        "value": "P",
        "label": "Inactive - Permanently inactive",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "A": {
        "value": "A",
        "label": "Active",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "TELECOMMUNICATION_EQUIPMENT": {
      "FX": {
        "value": "FX",
        "label": "Fax",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "X.400": {
        "value": "X.400",
        "label": "X.400 email address",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "TELECOMMUNICATION_USE": {
      "BPN": {
        "value": "BPN",
        "label": "Beeper number",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "WPN": {
        "value": "WPN",
        "label": "Work number",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "VACCINATION_ACTION_CODE": {
      "A": {
        "value": "A",
        "label": "Add",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "D": {
        "value": "D",
        "label": "Delete",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "VACCINATION_COMPLETION": {
      "PA": {
        "value": "PA",
        "label": "Partially Administered",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "NA": {
        "value": "NA",
        "label": "Not Administered",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "VACCINATION_CONFIDENTIALITY": {
      "R": {
        "value": "R",
        "label": "Restricted",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "U": {
        "value": "U",
        "label": "Usual control",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "VACCINATION_CPT_CODE": {
      "90682": {
        "value": "90682",
        "label": "Influenza virus vaccine, quadrivalent (RIV4), derived from recombinant DNA, hemagglutinin (HA) protein only, preservative and antibiotic free, for intramuscular use",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "185",
              "codeset": "VACCINATION_CVX_CODE"
            }
          ]
        }
      },
      "90681": {
        "value": "90681",
        "label": "rotavirus, monovalent",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "119",
              "codeset": "VACCINATION_CVX_CODE"
            }
          ]
        },
        "useDate": {}
      }
    },
    "VACCINATION_CVX_CODE": {
      "01": {
        "value": "01",
        "label": "DTP",
        "description": "diphtheria, tetanus toxoids and pertussis vaccine\n    \t\t",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "DTAP",
              "codeset": "VACCINE_GROUP"
            },
            {
              "value": "90701",
              "codeset": "VACCINATION_CPT_CODE"
            }
          ]
        },
        "useDate": {
          "notBefore": "19490101",
          "notExpectedBefore": "19490101",
          "notExpectedAfter": "19970101",
          "notAfter": "19970101"
        },
        "useAge": {
          "notBeforeMonth": 1,
          "notAfterMonth": 84
        },
        "conceptType": "vaccine",
        "testAge": "2 months"
      },
      "02": {
        "value": "02",
        "label": "OPV",
        "description": "trivalent poliovirus vaccine, live, oral Notes: This is\n    \t\t\tthe OPV that was used in the US",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "POLIO",
              "codeset": "VACCINE_GROUP"
            },
            {
              "value": "ORIMUNE",
              "codeset": "VACCINATION_TRADE_NAME"
            }
          ]
        },
        "useDate": {
          "notBefore": "19630101",
          "notExpectedAfter": "20100528",
          "notAfter": "20170210"
        },
        "useAge": {
          "notBeforeMonth": 1,
          "notAfterMonth": 1440
        },
        "conceptType": "vaccine",
        "testAge": "2 months"
      }
    },
    "VACCINATION_FUNDING_SOURCE": {
      "OTH": {
        "value": "OTH",
        "label": "Other",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "V01",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V02",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V03",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V04",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V05",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V22",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V23",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V24",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V25",
              "codeset": "FINANCIAL_STATUS_CODE"
            }
          ]
        }
      },
      "UNK": {
        "value": "UNK",
        "label": "Unspecified",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "V01",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V02",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V03",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V04",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V05",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V22",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V23",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V24",
              "codeset": "FINANCIAL_STATUS_CODE"
            },
            {
              "value": "V25",
              "codeset": "FINANCIAL_STATUS_CODE"
            }
          ]
        }
      }
    },
    "VACCINATION_INFORMATION_SOURCE": {
      "00": {
        "value": "00",
        "label": "New immunization record",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "01": {
        "value": "01",
        "label": "Historical information - source unspecified",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "VACCINATION_LOT_NUMBER_PATTERN": {
      "^[A-Z][0-9]{4,4}'-'[0-9]$": {
        "value": "^[A-Z][0-9]{4,4}'-'[0-9]$",
        "label": "A####-#",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "PMC",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            }
          ]
        }
      },
      "^\\QM\\E[0-9]{5,5}$": {
        "value": "^\\QM\\E[0-9]{5,5}$",
        "label": "M#####",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "SKB",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            }
          ]
        }
      }
    },
    "VACCINATION_MANUFACTURER_CODE": {
      "VAL": {
        "value": "VAL",
        "label": "Valneva",
        "description": "Distributes through Intercell in the US",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "IXIARO",
              "codeset": "VACCINATION_TRADE_NAME"
            },
            {
              "value": "42515-0001-01",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_USE"
            },
            {
              "value": "42515-0001-01",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_SALE"
            },
            {
              "value": "42515-0001-00",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_USE"
            },
            {
              "value": "62195-0051-01",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_USE"
            },
            {
              "value": "42515-0002-01",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_USE"
            },
            {
              "value": "62195-0051-10",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_SALE"
            },
            {
              "value": "42515-0002-01",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_SALE"
            },
            {
              "value": "62195-0051-01",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_SALE"
            },
            {
              "value": "IXCHIQ",
              "codeset": "VACCINATION_TRADE_NAME"
            },
            {
              "value": "42515-0003-00",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_USE"
            },
            {
              "value": "42515-0003-01",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_SALE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20160719"
        }
      },
      "NAV": {
        "value": "NAV",
        "label": "North American Vaccine, Inc.",
        "description": "part of Baxter",
        "codeStatus": {
          "status": "Valid"
        },
        "useDate": {
          "notExpectedAfter": "20100528",
          "notAfter": "20100528"
        }
      }
    },
    "VACCINATION_NDC_CODE": {
      "49281-0248-58": {
        "value": "49281-0248-58",
        "label": "IMOVAX RABIES",
        "description": "Sanofi Pasteur Inc. - RABIES VIRUS STRAIN PM-1503-3M ANTIGEN (PROPIOLACTONE INACTIVATED)",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "175",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "PMC",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            },
            {
              "value": "49281-0250-51",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_SALE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20130930",
          "notAfter": "20211207"
        }
      },
      "49281-0560-05": {
        "value": "49281-0560-05",
        "label": "DTAP-IPV",
        "description": "Sanofi Pasteur Inc. - DIPHTHERIA AND TETANUS TOXOIDS AND ACELLULAR PERTUSSIS ADSORBED, INACTIVATED POLIOVIRUS",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "120",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "PMC",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            },
            {
              "value": "49281-0510-05",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_SALE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20080620",
          "notExpectedAfter": "20230324",
          "notAfter": "20230924"
        }
      },
      "49281033778": {
        "value": "49281033778",
        "label": "FLUZONE QUADRIVALENT SOUTHERN HEMISPHERE",
        "description": "Sanofi Pasteur Inc. - Influenza, Southern Hemisphere, Multi-Dose 0.5 mL (2021 season southern hemisphere)",
        "codeStatus": {
          "status": "Deprecated",
          "deprecated": {
            "newCodeValue": "49281-0337-78",
            "reason": "Use 11-digit format with dashes",
            "effectiveDate": "20210330"
          }
        }
      }
    },
    "VACCINATION_NDC_CODE_UNIT_OF_SALE": {
      "49281-0719-10": {
        "value": "49281-0719-10",
        "label": "Flublok Quadrivalent",
        "description": "Sanofi Pasteur Inc. - influenza, quadrivalent, recombinant (2019-2020)",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "185",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "PMC",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            },
            {
              "value": "49281-0719-88",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_USE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20190701",
          "notAfter": "20200630"
        }
      },
      "19515-0894-52": {
        "value": "19515-0894-52",
        "label": "Flulaval Quadrivalent",
        "description": "ID Biomedical Corporation of Quebec - INFLUENZA VIRUS VACCINE",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "150",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "IDB",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            },
            {
              "value": "19515-0894-41",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_USE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20140701",
          "notAfter": "20150630"
        }
      },
      "49281056415": {
        "value": "49281056415",
        "label": "QUADRACEL",
        "description": "Sanofi Pasteur Inc. - DTAP adsorbed and inactivated poliovirus vaccine",
        "codeStatus": {
          "status": "Deprecated",
          "deprecated": {
            "newCodeValue": "49281-0564-15",
            "reason": "Use 11-digit format with dashes",
            "effectiveDate": "20220209"
          }
        }
      }
    },
    "VACCINATION_NDC_CODE_UNIT_OF_USE": {
      "49281-0248-58": {
        "value": "49281-0248-58",
        "label": "IMOVAX RABIES",
        "description": "Sanofi Pasteur Inc. - RABIES VIRUS STRAIN PM-1503-3M ANTIGEN (PROPIOLACTONE INACTIVATED)",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "175",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "PMC",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            },
            {
              "value": "49281-0250-51",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_SALE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20130930",
          "notAfter": "20211207"
        }
      },
      "49281-0560-05": {
        "value": "49281-0560-05",
        "label": "DTAP-IPV",
        "description": "Sanofi Pasteur Inc. - DIPHTHERIA AND TETANUS TOXOIDS AND ACELLULAR PERTUSSIS ADSORBED, INACTIVATED POLIOVIRUS",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "120",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "PMC",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            },
            {
              "value": "49281-0510-05",
              "codeset": "VACCINATION_NDC_CODE_UNIT_OF_SALE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20080620",
          "notExpectedAfter": "20230324",
          "notAfter": "20230924"
        }
      },
      "49281033778": {
        "value": "49281033778",
        "label": "FLUZONE QUADRIVALENT SOUTHERN HEMISPHERE",
        "description": "Sanofi Pasteur Inc. - Influenza, Southern Hemisphere, Multi-Dose 0.5 mL (2021 season southern hemisphere)",
        "codeStatus": {
          "status": "Deprecated",
          "deprecated": {
            "newCodeValue": "49281-0337-78",
            "reason": "Use 11-digit format with dashes",
            "effectiveDate": "20210330"
          }
        }
      }
    },
    "VACCINATION_ORDER_CONTROL_CODE": {
      "RE": {
        "value": "RE",
        "label": "Observations to follow",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "OK": {
        "value": "OK",
        "label": "Order accepted & OK",
        "description": "",
        "codeStatus": {
          "status": "Invalid"
        }
      }
    },
    "VACCINATION_REACTION": {
      "VXC9": {
        "value": "VXC9",
        "label": "persistent, inconsolable cryting lasting > 3 hours within 48 hours of dose",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "VXC14": {
        "value": "VXC14",
        "label": "Rash within 14 days of dose",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "VACCINATION_REFUSAL": {
      "00": {
        "value": "00",
        "label": "Parental decision",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "01": {
        "value": "01",
        "label": "Religious exemption",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "VACCINATION_SPECIAL_INDICATIONS": {
      "VXC7": {
        "value": "VXC7",
        "label": "Rabies exposure within previous 10 days",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "VXC8": {
        "value": "VXC8",
        "label": "Member of special group",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "VACCINATION_TRADE_NAME": {
      "PENTACEL": {
        "value": "PENTACEL",
        "label": "DTaP-Hib-IPV",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "120",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "PMC",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20100528"
        }
      },
      "Afluria quadrivalent, preservative free, pediatric": {
        "value": "Afluria quadrivalent, preservative free, pediatric",
        "label": "Influenza, injectable,quadrivalent, preservative free, pediatric",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "161",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "SEQ",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20190826"
        }
      }
    },
    "VACCINATION_VALIDITY": {
      "V": {
        "value": "V",
        "label": "Valid",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "I": {
        "value": "I",
        "label": "Invalid",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "VALID": {
        "value": "VALID",
        "label": "Valid",
        "description": "",
        "codeStatus": {
          "status": "Deprecated"
        }
      }
    },
    "VACCINATION_VIS_CVX_CODE": {
      "45": {
        "value": "45",
        "label": "Hepatitis B VIS",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "89": {
        "value": "89",
        "label": "Polio VIS",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    },
    "VACCINATION_VIS_DOC_TYPE": {
      "253088698300025711110330": {
        "value": "253088698300025711110330",
        "label": "Yellow Fever VIS",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "183",
              "codeset": "VACCINATION_VIS_VACCINES"
            },
            {
              "value": "37",
              "codeset": "VACCINATION_VIS_VACCINES"
            }
          ]
        },
        "useDate": {
          "notBefore": "20110330"
        }
      },
      "253088698300048611220101": {
        "value": "253088698300048611220101",
        "label": "COVID-19 Pfizer BioNTech EUA Recipient-Caregiver Fact Sheet- Pediatric <5 yrs",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "219",
              "codeset": "VACCINATION_VIS_VACCINES"
            },
            {
              "value": "302",
              "codeset": "VACCINATION_VIS_VACCINES"
            }
          ]
        },
        "useDate": {
          "notBefore": "20220301"
        }
      }
    },
    "VACCINATION_VIS_VACCINES": {
      "03": {
        "value": "03",
        "label": "MMR",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "253088698300012711120420",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300012711180212",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300012711190815",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300012711210806",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20180212"
        }
      },
      "08": {
        "value": "08",
        "label": "Hep B, adolescent or pediatric",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "253088698300026411141022",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300005911120202",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300005911160720",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300026411121116",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300026411151105",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300005911181012",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300005911190815",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300026411200401",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300005911211015",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300026411211015",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300005911230512",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            },
            {
              "value": "253088698300026411230724",
              "codeset": "VACCINATION_VIS_DOC_TYPE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20151105"
        }
      }
    },
    "VACCINE_GROUP": {
      "Lyme disease": {
        "value": "Lyme disease",
        "label": "Lyme Disease",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "66",
              "codeset": "VACCINATION_CVX_CODE"
            }
          ]
        }
      },
      "H5N1 flu": {
        "value": "H5N1 flu",
        "label": "Influenza, H5N1-1203",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "123",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "160",
              "codeset": "VACCINATION_CVX_CODE"
            }
          ]
        }
      }
    },
    "VACCINE_PRODUCT": {
      "PENTACEL": {
        "value": "PENTACEL",
        "label": "DTaP-Hib-IPV",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "120",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "PMC",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20080101",
          "notExpectedBefore": "20080101"
        }
      },
      "CERVARIX": {
        "value": "CERVARIX",
        "label": "HPV, bivalent",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        },
        "reference": {
          "linkTo": [
            {
              "value": "118",
              "codeset": "VACCINATION_CVX_CODE"
            },
            {
              "value": "SKB",
              "codeset": "VACCINATION_MANUFACTURER_CODE"
            }
          ]
        },
        "useDate": {
          "notBefore": "20100101",
          "notExpectedBefore": "20100101"
        }
      }
    },
    "VACCINE_TYPE": {},
    "null": {
      "VXC25": {
        "value": "VXC25",
        "label": "History of Arthus hypersenstiviity reaction to a tetanus-containing vaccine administered <10 years previously",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      },
      "302215000": {
        "value": "302215000",
        "label": "Thrombocytopenic disorder (disorder)",
        "description": "",
        "codeStatus": {
          "status": "Valid"
        }
      }
    }
  },
  "productMap": {}
};
