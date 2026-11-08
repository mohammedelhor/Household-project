"""اكتب ملف اقتراحات تجريبياً لمستخدم واحد على قاعدة DEV فقط.

لماذا؟ الملف الحقيقي يأتي من خط البيانات/التعلّم، ويتعلم من مشتريات كثيرة ومن
نطاقات (مستخدمين/أسر) خاصة به. حسابك التجريبي بلا تاريخ تقريباً، فالملف الحقيقي
لن يحتوي له شيئاً ولا يمكن رؤية شاشة الاقتراحات بمحتوى.

هذا السكربت يكتب ملفاً صغيراً ومزيفاً بوضوح لمستخدمك، لترى الشاشات
(متأخر / قريب / لاحق / لا تاريخ كافٍ). لا يغيّر شيئاً في قاعدة البيانات:
يقرأ فقط رقم المستخدم وبعض المنتجات ثم يكتب ملفاً تحت data_lake/ (يتجاهله Git).

الأمان:
* يرفض العمل ما لم تقل القاعدة نفسها إنها بيئة DEV (فحص العلامة نفسه).
* الملف للشاشات المحلية فقط: لا توجّه به API حقيقياً.

الاستعمال:
    uv run python scripts/dev_sample_suggestions.py you@example.com
ثم في الطرفية التي تشغّل الـ API:
    $env:SUGGESTIONS_PATH = "E:\\household-intelligence\\data_lake\\dev_sample\\suggestions.json"
    uv run uvicorn backend.app.main:app --port 8001
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv  # noqa: E402
from sqlalchemy import create_engine, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from backend.app.core.db_safety import check_environment  # noqa: E402
from backend.app.db.models import Product, User  # noqa: E402
from ml.suggest import SERVING_SCHEMA_VERSION  # noqa: E402

DEFAULT_PATH = PROJECT_ROOT / "data_lake" / "dev_sample" / "suggestions.json"

# (أيام منذ آخر شراء، الفاصل المعتاد بالأيام، عدد الفواصل "المعروفة")
SHAPES = [
    (9, 7, 8),     # متوقع قبل يومين     -> overdue، تاريخ طويل
    (12, 14, 3),   # متوقع بعد يومين     -> due soon، تاريخ متوسط
    (5, 17, 1),    # متوقع بعد 12 يوماً  -> later، تاريخ قصير
    (3, None, 0),  # شراء واحد فقط       -> لا تاريخ كافٍ
]


def strength(gaps: int) -> str:
    """نفس درجات ml/evidence.py: كمية التاريخ، وليست احتمالاً."""
    if gaps >= 7:
        return "long"
    if gaps >= 3:
        return "moderate"
    return "short" if gaps >= 1 else "none"


def main() -> int:
    parser = argparse.ArgumentParser(description="Write a SAMPLE suggestions file for ONE dev user.")
    parser.add_argument("email", help="e-mail حسابك على dev")
    parser.add_argument("--out", type=Path, default=DEFAULT_PATH)
    args = parser.parse_args()

    load_dotenv(PROJECT_ROOT / ".env")
    url = os.getenv("DATABASE_URL")
    if not url:
        print("STOP: DATABASE_URL is not set (it should point to the dev database).")
        return 1

    ok, message = check_environment(url, "dev")
    if not ok:
        print(f"STOP: {message}")
        return 1

    engine = create_engine(url)
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.email == args.email.strip().lower()))
        if user is None:
            print(f"STOP: no user with e-mail {args.email} in this database.")
            return 1
        products = list(db.scalars(
            select(Product).where(Product.is_active.is_(True)).order_by(Product.id).limit(len(SHAPES))
        ))
    if not products:
        print("STOP: there are no products yet. Add an item in the app first.")
        return 1

    today = datetime.now(timezone.utc).date()
    entries = []
    for product, (since, gap, gaps) in zip(products, SHAPES):
        last = today - timedelta(days=since)
        expected = (last + timedelta(days=gap)) if gap is not None else None
        entries.append({
            "scope_type": "user",
            "scope_id": user.id,
            "product_id": product.id,
            "product_name": product.name,
            "last_purchase_date": last.isoformat(),
            "typical_gap_days": gap,
            "expected_date": expected.isoformat() if expected else None,
            "history_strength": strength(gaps),
            "gaps_used": gaps,
        })

    now = datetime.now(timezone.utc)
    payload = {
        "schema_version": SERVING_SCHEMA_VERSION,
        "generated_at": now.isoformat(),
        "as_of_date": now.date().isoformat(),
        "dataset": {"run_id": "dev-sample", "input_fingerprint": "dev-sample"},
        "suggestions": entries,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"wrote {len(entries)} sample suggestions for user id {user.id}: {args.out}")
    print("Now set SUGGESTIONS_PATH to that file in the terminal that runs the API.")
    return 0


if __name__ == "__main__":
    sys.exit(main())