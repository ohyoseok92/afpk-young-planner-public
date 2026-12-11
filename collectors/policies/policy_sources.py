"""Public policy source inventory. URLs are sources to capture, not approved rules.

Each policy has its own executable module in this directory. `source_tier` is
provenance, not a claim that every figure in the page is current or applicable.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class PolicySource:
    title: str
    url: str
    terms: tuple[str, ...]
    source_tier: str = "official"


SOURCES: dict[str, PolicySource] = {
    "youth_future_savings": PolicySource("청년미래적금", "https://www.kinfa.or.kr/financialProduct/youthFutureSavings.do", ("청년미래적금", "정부기여금", "가입대상", "금리")),
    "isa_tax": PolicySource("ISA 세제 혜택", "https://law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1033258305", ("개인종합자산관리계좌", "비과세", "200만원", "400만원")),
    "income_contingent_student_loan": PolicySource("취업 후 상환 학자금대출", "https://www.kosaf.go.kr/ko/tuition.do?pg=tuition13", ("취업 후 상환", "2026년도 2학기", "1.7")),
    "youth_housing_subscription": PolicySource("청년 주택드림 청약통장", "https://nhuf.molit.go.kr/FP/FP07/FP0701/FP07010301.jsp", ("청년 주택드림", "가입 대상", "금리", "납입")),
    "culture_deduction": PolicySource("문화비 소득공제", "https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1033516335", ("문화체육사용분", "체육시설", "100분의 30")),
    "housing_savings_deduction": PolicySource("주택청약 소득공제", "https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1033071451", ("주택청약종합저축", "2028년", "300만원", "100분의 40")),
    "rent_tax_credit": PolicySource("월세 세액공제", "https://law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1031942147", ("월세액", "세액공제", "8천만원", "100분의 15")),
    "newlywed_rent_loan": PolicySource("신혼부부전용 버팀목 전세자금대출", "https://nhuf.molit.go.kr/FP/FP05/FP0502/FP05020402.jsp", ("신혼부부전용", "대출대상", "대출금리", "대출한도")),
    "newlywed_special_supply": PolicySource("신혼부부 주택 특별공급", "https://apply.lh.or.kr/lhapply/cm/cntnts/cntntsView.do?mi=1265&cntntsId=1051", ("신혼부부", "특별공급", "입주자모집")),
    "newlywed_purchase_loan": PolicySource("신혼부부 디딤돌 구입자금대출", "https://nhuf.molit.go.kr/FP/FP05/FP0503/FP05030601.jsp", ("신혼부부전용 구입자금", "대출대상", "대출한도", "금리")),
    "marriage_birth_gift_deduction": PolicySource("혼인·출산 증여재산공제", "https://www.law.go.kr/LSW/lsLinkProc.do?chrClsCd=010202&datClsCd=010102&gubun=admRul&joNo=005302000&lsNm=%EC%83%81%EC%86%8D%EC%84%B8+%EB%B0%8F+%EC%A6%9D%EC%97%AC%EC%84%B8%EB%B2%95&mode=10", ("혼인", "출산", "증여재산 공제")),
    "first_home_acquisition_tax": PolicySource("생애최초 주택 취득세 감면", "https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1025285313", ("생애최초", "취득세", "12억원", "2028년")),
    "marriage_tax_credit": PolicySource("결혼 세액공제", "https://law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1033960477", ("혼인", "세액공제", "50만원", "2026년")),
    "first_meeting_voucher": PolicySource("첫만남이용권", "https://www.mohw.go.kr/menu.es?mid=a10711020100", ("첫만남이용권", "출생아", "지원금액")),
    "parental_benefit": PolicySource("부모급여", "https://www.mohw.go.kr/menu.es?mid=a10711030600", ("부모급여", "지원대상", "지원금액")),
    "child_allowance": PolicySource("아동수당", "https://www.mohw.go.kr/menu.es?mid=a10711030100", ("아동수당", "지원대상", "지원금액")),
    "parental_leave": PolicySource("육아휴직 급여", "https://www.work24.go.kr/cm/c/f/1100/selecSystInfo.do?systClId=SC00000251&systId=SI00000402", ("육아휴직급여", "지원요건", "상한액")),
    "dual_parent_leave": PolicySource("부모함께육아휴직제", "https://www.work24.go.kr/cm/c/f/1100/selecSystInfo.do?systClId=SC00000251&systId=SI00000402", ("부모 함께 육아휴직제", "육아휴직", "6개월")),
    "newborn_rent_loan": PolicySource("신생아 특례 버팀목 전세자금대출", "https://www.myhome.go.kr/hws/portal/cont/selectBabySpecialCaseCrutchLoneView.do", ("신생아", "버팀목", "대출한도", "금리")),
    "newborn_purchase_loan": PolicySource("신생아 특례 디딤돌 구입자금대출", "https://www.myhome.go.kr/hws/portal/cont/selectBabySpecialCaseStepStoneLoneView.do", ("신생아", "디딤돌", "대출한도", "금리")),
    "dependent_deduction": PolicySource("기본공제", "https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1032460449", ("기본공제", "부양가족", "150만원")),
    "education_tax_credit": PolicySource("교육비 세액공제", "https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1031986501", ("교육비", "세액", "15")),
    "medical_tax_credit": PolicySource("의료비 세액공제", "https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1033409473", ("의료비", "세액", "15")),
    "child_tax_credit": PolicySource("자녀 세액공제", "https://law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1032881079", ("자녀세액공제", "출산", "입양")),
    "national_pension": PolicySource("국민연금", "https://www.nps.or.kr/pnsinfo/ntpsklg/getOHAF0056M0.do", ("노령연금", "가입기간", "지급개시연령")),
    "retirement_db": PolicySource("퇴직연금 DB", "https://www.moel.go.kr/retirementpay.do", ("확정급여형 퇴직연금제도", "DB", "퇴직연금")),
    "retirement_dc": PolicySource("퇴직연금 DC", "https://www.moel.go.kr/retirementpay.do", ("확정기여형 퇴직연금제도", "DC", "퇴직연금")),
    "individual_retirement_pension": PolicySource("개인형 IRP", "https://www.moel.go.kr/retirementpay.do", ("개인형퇴직연금제도", "IRP", "퇴직연금")),
    "reverse_mortgage": PolicySource("주택연금", "https://www.hf.go.kr/ko/sub03/sub03_01_01_01.do", ("주택연금", "가입요건", "주택가격")),
}
