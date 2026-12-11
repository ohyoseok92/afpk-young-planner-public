// A dated directory of official pages. CheckedAt is our review date, not an effective date.
export const policyCatalog = {
  schemaVersion: 1,
  checkedAt: "2026-10-27",
  records: [
    {id:"housing-loan",category:"주거",title:"주택도시기금 신혼부부전용 전세자금",agency:"주택도시기금",description:"전세자금대출의 대상·한도·금리와 신청 경로를 기관 원문에서 확인합니다.",url:"https://nhuf.molit.go.kr/FP/FP05/FP0502/FP05020402.jsp",keywords:["전세자금","전세대출","신혼","주거"],checkedAt:"2026-10-27",sourceUpdatedAt:null,sourceYear:null},
    {id:"newlywed-special-supply",category:"주거",title:"LH 신혼부부 특별공급 공고",agency:"한국토지주택공사",description:"신청할 단지의 입주자모집공고에서 자격과 기준일을 확인합니다. 현재는 단지별 조건을 검토하지 않았습니다.",url:"https://apply.lh.or.kr/lhapply/cm/cntnts/cntntsView.do?mi=1265&cntntsId=1051",keywords:["신혼부부","특별공급","특공"],checkedAt:null,sourceUpdatedAt:null,sourceYear:null},
    {id:"parental-leave",category:"출산·육아",title:"고용24 육아휴직급여",agency:"고용24",description:"육아휴직급여의 신청 기간과 조건을 고용24 원문에서 확인합니다.",url:"https://www.work24.go.kr/cm/c/f/1100/selecSystInfo.do?systClId=SC00000251&systId=SI00000402",keywords:["육아휴직","휴직급여","휴직"],checkedAt:"2026-10-27",sourceUpdatedAt:"2025-09-15",sourceYear:null},
    {id:"parent-benefit",category:"출산·육아",title:"보건복지부 부모급여",agency:"보건복지부",description:"부모급여의 지원 내용과 신청 조건을 보건복지부 원문에서 확인합니다.",url:"https://www.mohw.go.kr/menu.es?mid=a10711030600",keywords:["부모급여","출산","양육","육아"],checkedAt:"2026-10-27",sourceUpdatedAt:null,sourceYear:null},
    {id:"education-2026",category:"교육",title:"교육부 2026년 교육급여·교육비 안내",agency:"교육부",description:"2026년 교육급여·교육비의 신청 절차와 지원 기준을 확인합니다.",url:"https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=105459&lev=0&m=020402&opType=N&s=moe",keywords:["교육급여","교육비","학교","교육"],checkedAt:"2026-10-27",sourceUpdatedAt:"2026-03-03",sourceYear:2026},
    {id:"public-benefits-api",category:"공통",title:"행정안전부 공공서비스 혜택 정보",agency:"행정안전부·공공데이터포털",description:"정부·지자체 혜택 목록과 상세 정보를 제공하는 공식 API의 설명입니다. 사이트는 아직 API 인증키로 사업을 조회하지 않습니다.",url:"https://www.data.go.kr/data/15113968/openapi.do",keywords:["정책","혜택","지원","제도"],checkedAt:"2026-10-27",sourceUpdatedAt:"2025-12-29",sourceYear:null},
    {id:"rent-transactions",category:"주거",title:"국토교통부 전월세 실거래가",agency:"국토교통부",description:"지역과 계약월별로 신고된 주택 임대차 거래를 확인합니다.",url:"https://www.data.go.kr/data/15126474/openapi.do",keywords:["전월세","임대차","전세"],checkedAt:null,sourceUpdatedAt:null,sourceYear:null},
    {id:"jobs-training",category:"취업",title:"고용24 일자리·훈련",agency:"고용24",description:"취업과 직업훈련에 관한 지원사업을 검색합니다.",url:"https://www.work24.go.kr/",keywords:["취업","훈련"],checkedAt:null,sourceUpdatedAt:null,sourceYear:null},
    {id:"health-insurance",category:"건강",title:"국민건강보험",agency:"국민건강보험공단",description:"건강보험 자격과 보험료 관련 안내를 확인합니다.",url:"https://www.nhis.or.kr/",keywords:["건강보험","보험료"],checkedAt:null,sourceUpdatedAt:null,sourceYear:null},
    {id:"pension-estimate",category:"노후",title:"국민연금 예상연금 조회",agency:"국민연금공단",description:"본인 인증 후 확인한 예상액을 직접 입력해 계획에 반영할 수 있습니다.",url:"https://www.nps.or.kr/elctcvlcpt/comm/getOHAC0000M3.do",keywords:["국민연금","예상연금","노후"],checkedAt:null,sourceUpdatedAt:null,sourceYear:null},
    {id:"law-service",category:"공통",title:"국가법령정보센터",agency:"법제처",description:"법령의 조문과 시행일, 개정 내역을 확인합니다.",url:"https://open.law.go.kr/LSO/information/service.do",keywords:["법령","법률"],checkedAt:null,sourceUpdatedAt:null,sourceYear:null},
    {id:"kosis",category:"공통",title:"KOSIS 국가통계포털",agency:"국가데이터처",description:"소득·가구·생활 통계의 표와 기준 시점을 확인합니다.",url:"https://kosis.kr/openapi/devGuide/devGuide_0201List.do",keywords:["통계","평균"],checkedAt:null,sourceUpdatedAt:null,sourceYear:null},
  ],
};

export function verifiedPolicies(query="") {
  const verified=policyCatalog.records.filter(record=>record.checkedAt);
  const q=String(query).replace(/\s+/g,"");
  const matches=verified.filter(record=>record.keywords.some(keyword=>q.includes(keyword.replace(/\s+/g,""))));
  return (matches.length?matches:verified.filter(record=>record.id==="public-benefits-api")).slice(0,4);
}
