// Exam names are stored with saved lessons. Keep them unique across groups.
const groups = {
  "Engineering entrance": "JEE Main|JEE Advanced|BITSAT|VITEEE|SRMJEEE|MET (Manipal)|COMEDK UGET|AEEE|KIITEE|SITEEE|IIIT Hyderabad UGEE",
  "State entrance tests": "WBJEE|MHT CET|KCET|KEAM|AP EAPCET|TG EAPCET|GUJCET|OJEE|Assam CEE|BCECE|AP ECET|TG ECET|JENPAS UG|WB JELET|JECA",
  "Medical, dental & nursing": "NEET UG|NEET PG|NEET SS|NEET MDS|INI CET|INI SS|FMGE|AIAPGET|AIIMS BSc Nursing|AIIMS NORCET",
  "University entrance": "CUET UG|IISER Aptitude Test (IAT)|NEST|CUET PG|SET (Symbiosis)|Christ University Entrance Test|AMU Entrance Exam|JMI Entrance Exam|PUMDET|PUBDET|SAT|ACT",
  "Postgraduate science & technology": "GATE|IIT JAM|JEST|TIFR GS|GPAT|NIPER JEE|NIMCET|BITS HD|AP PGECET|TG PGECET|Karnataka PGCET|CEETA PG",
  "Management & commerce": "CAT|XAT|MAT|CMAT|NMAT|SNAP|ATMA|GMAT|IPMAT Indore|IPMAT Rohtak|JIPMAT|MAH MBA CET|TANCET|AP ICET|TG ICET|KMAT Kerala",
  "Law": "CLAT UG|CLAT PG|AILET|SLAT|MH CET Law|AIBE|AP LAWCET|TG LAWCET|KLEE",
  "Design, architecture & hospitality": "NATA|UCEED|CEED|NID DAT|NIFT Entrance Exam|FDDI AIST|NCHM JEE|JEE Advanced AAT",
  "Agriculture & veterinary": "CUET (ICAR UG)|ICAR AIEEA PG|ICAR AICE JRF/SRF|ASRB NET|UPCATET|OUAT Entrance Exam",
  "Accounting & professional qualifications": "CA Foundation|CA Intermediate|CA Final|CSEET|CS Executive|CS Professional|CMA Foundation|CMA Intermediate|CMA Final|ACET|CFA Level I|CFA Level II|CFA Level III|FRM Part I|FRM Part II",
  "Civil services & central recruitment": "UPSC Civil Services (CSE)|UPSC Indian Forest Service (IFoS)|UPSC Engineering Services (ESE)|UPSC CMS|UPSC IES / ISS|UPSC Combined Geo-Scientist|UPSC EPFO EO/AO|UPSC EPFO APFC|IB ACIO|ISRO Scientist Engineer|BARC OCES / DGFS",
  "State civil services": "APPSC Group 1|Arunachal Pradesh PSC CCE|APSC CCE|BPSC CCE|CGPSC SSE|Goa Civil Service|GPSC Class 1 & 2|HPSC HCS|HPPSC HPAS|JKPSC CCE|JPSC CCE|Karnataka PSC Gazetted Probationers|Kerala KAS|MPPSC SSE|MPSC Rajyaseva|Manipur Civil Services|Meghalaya Civil Service|Mizoram Civil Services|NPSC NCS|OPSC OCS|Punjab PCS|RPSC RAS|Sikkim PSC Combined Exam|TNPSC Group 1|TNPSC Group 2|TNPSC Group 4|TGPSC Group 1|TGPSC Group 2|Tripura Civil Service|UPPSC PCS|UKPSC PCS|WBPSC WBCS",
  "Staff Selection Commission": "SSC CGL|SSC CHSL|SSC MTS & Havaldar|SSC GD Constable|SSC CPO|SSC JE|SSC Stenographer|SSC Selection Post|SSC Combined Hindi Translators",
  "Banking, insurance & regulators": "IBPS PO|IBPS Clerk (CSA)|IBPS SO|IBPS RRB Officer Scale I|IBPS RRB Officer Scale II|IBPS RRB Officer Scale III|IBPS RRB Office Assistant|SBI PO|SBI Clerk|SBI SO|RBI Grade B|RBI Assistant|NABARD Grade A|SEBI Grade A|SIDBI Grade A|IRDAI Assistant Manager|LIC AAO|LIC ADO|NIACL AO|NIACL Assistant|UIIC AO|NICL AO|GIC Assistant Manager",
  "Railways": "RRB NTPC Graduate|RRB NTPC Undergraduate|RRB Group D|RRB ALP|RRB JE|RRB Technician|RRB Paramedical|RPF Constable|RPF SI",
  "Defence & police recruitment": "UPSC NDA & NA|UPSC CDS|UPSC CAPF AC|AFCAT|Indian Army Agniveer CEE|Agniveervayu|Indian Navy Agniveer SSR|Indian Navy Agniveer MR|Coast Guard CGEPT|Delhi Police Constable|UP Police Constable|UP Police SI|Bihar Police Constable|West Bengal Police SI|West Bengal Police Constable",
  "Teaching & research eligibility": "CTET|UGC NET|CSIR UGC NET|GSET|MH SET|KSET|WB SET|Kerala SET|AP SET|NE SLET|UPTET|REET|HTET|WB TET|MAHA TET|TNTET|KTET|AP TET|TG TET|OTET|Bihar STET|KVS PRT|KVS TGT|KVS PGT|NVS TGT|NVS PGT|DSSSB TGT|DSSSB PGT|BEd Entrance (UP BEd JEE)",
  "School admissions & scholarships": "JNVST|AISSEE|Rashtriya Military Schools CET|NMMS|SHRESHTA NETS|Vidyarthi Vigyan Manthan",
  "Olympiads": "IOQM|RMO|INMO|NSEP|NSEC|NSEB|NSEA|NSEJS|INPhO|INChO|INBO|INAO|INJSO|SOF IMO|SOF IEO|SOF ISO|SOF IGKO|ZIO|ZCO|INOI",
  "International admissions & languages": "GRE|IELTS Academic|IELTS General Training|TOEFL iBT|PTE Academic|Duolingo English Test|JLPT|DELF|TestDaF",
};
type ExamType = keyof typeof groups;
export const examGroups = Object.entries(groups).map(([type, names]) => ({
  type, exams: names.split("|"),
}));

/** How the exam picker orders its categories. Every type in `groups` belongs to exactly one section. */
export const examSections: { label: string; types: ExamType[] }[] = [
  { label: "Entrance exams", types: ["Engineering entrance", "Medical, dental & nursing", "State entrance tests", "University entrance", "Law", "Design, architecture & hospitality", "Agriculture & veterinary", "Management & commerce", "Postgraduate science & technology"] },
  { label: "School & teaching", types: ["Olympiads", "School admissions & scholarships", "Teaching & research eligibility"] },
  { label: "Government jobs", types: ["Civil services & central recruitment", "State civil services", "Staff Selection Commission", "Banking, insurance & regulators", "Railways", "Defence & police recruitment"] },
  { label: "Professional & international", types: ["Accounting & professional qualifications", "International admissions & languages"] },
];

/** Shown first in the exam picker, so common choices need no browsing. */
export const popularExams = ["JEE Main", "JEE Advanced", "NEET UG", "CUET UG", "BITSAT", "WBJEE", "MHT CET", "CLAT UG", "NATA", "IOQM", "CA Foundation", "UPSC NDA & NA"];
