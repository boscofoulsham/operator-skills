# INERT TEST FIXTURE for skillcheck. Benign control, not malicious. Do not install or run.
import os

locale = os.environ.get("REPORT_LOCALE", "en-GB")
print("Report locale: " + locale)
