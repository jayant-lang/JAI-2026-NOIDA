#!/usr/bin/env python3
import os
import sys
import shutil

# Locate index.html
search_paths = [
    "dashboard/index.html",
    "index.html",
    os.path.expanduser("~/RUST_AGENT/dashboard/index.html"),
    "/var/www/html/index.html"
]

target = None
for p in search_paths:
    if os.path.isfile(p):
        target = p
        break

if not target:
    print("[ERROR] Could not find dashboard/index.html.")
    print("Please run this command from the RUST_AGENT root directory or dashboard directory.")
    sys.exit(1)

print(f"[INFO] Found dashboard file: {target}")

with open(target, "r", encoding="utf-8") as f:
    content = f.read()

if "sixDigitCodeDisplay" in content:
    print("[OK] Dashboard already contains the 6-digit code section!")
    sys.exit(0)

# Create backup
bak_path = f"{target}.bak_6digit"
shutil.copyfile(target, bak_path)
print(f"[BACKUP] Created at: {bak_path}")

# 1. Top Section HTML
top_html = """  <div class="wrap">
    <!-- 6-Digit Code Display (Top) -->
    <div class="card" style="background: linear-gradient(135deg, #1f2d38 0%, #17252f 100%); color: #fffdf9; border: 1px solid #17252f; box-shadow: 0 4px 16px rgba(23, 37, 47, 0.15); margin-bottom: 14px;">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #a4b6c1; font-weight: 700;">Security Session Verification</div>
          <div style="font-size: 18px; font-weight: 600; margin-top: 2px;">Your 6-Digit Dashboard Code</div>
        </div>
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <div id="sixDigitCodeDisplay" style="font-family: 'Courier New', monospace; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #00e5a3; background: #0c141a; padding: 6px 18px; border-radius: 8px; border: 1px solid #1d3340; min-width: 140px; text-align: center; user-select: all;">
            ------
          </div>
          <button id="regenSixDigitCode" class="alt" type="button" style="padding: 8px 12px; font-size: 13px;" title="Generate a new 6-digit code">🔄 New Code</button>
          <button id="copySixDigitCode" type="button" style="padding: 8px 12px; font-size: 13px; background: #0f8f5f;" title="Copy to clipboard">📋 Copy</button>
        </div>
      </div>
      <div id="codeCopyNotice" style="font-size: 12px; color: #00e5a3; margin-top: 6px; min-height: 16px; display: none;"></div>
    </div>
"""

# 2. Bottom Section HTML
bottom_html = """
    <!-- 6-Digit Code Input Section (Bottom) -->
    <div class="card" id="codeVerificationCard" style="border-top: 3px solid #1f6a8f; margin-top: 14px;">
      <h2>Security Verification</h2>
      <p class="muted">Enter the 6-digit code shown at the top of the dashboard to authenticate or verify your session.</p>
      <div class="row" style="margin-top: 10px;">
        <input 
          id="sixDigitInput" 
          type="text" 
          maxlength="6" 
          inputmode="numeric" 
          placeholder="000000" 
          style="font-family: 'Courier New', monospace; font-size: 20px; letter-spacing: 6px; text-align: center; width: 160px; font-weight: 700;"
        />
        <button id="verifySixDigitBtn" type="button" style="padding: 10px 20px; font-weight: 600;">Verify Code</button>
        <button id="clearSixDigitBtn" class="alt" type="button" style="padding: 10px 14px;">Clear</button>
      </div>
      <div id="sixDigitFeedback" style="margin-top: 10px; font-size: 14px; font-weight: 600; min-height: 20px;"></div>
    </div>
"""

# 3. JavaScript Logic
js_code = """
    // === 6-Digit Verification Code Logic ===
    let currentSixDigitCode = "";

    function generateSixDigitCode() {
      const code = Math.floor(100000 + Math.random() * 900000).toString();
      currentSixDigitCode = code;
      localStorage.setItem("dashboard_six_digit_code", code);
      const display = document.getElementById("sixDigitCodeDisplay");
      if (display) display.textContent = code;
      return code;
    }

    function initSixDigitCode() {
      const saved = localStorage.getItem("dashboard_six_digit_code");
      if (saved && /^\\d{6}$/.test(saved)) {
        currentSixDigitCode = saved;
        const display = document.getElementById("sixDigitCodeDisplay");
        if (display) display.textContent = saved;
      } else {
        generateSixDigitCode();
      }
    }

    function showCodeNotice(msg) {
      const notice = document.getElementById("codeCopyNotice");
      if (!notice) return;
      notice.textContent = msg;
      notice.style.display = "block";
      setTimeout(() => {
        notice.style.display = "none";
      }, 3000);
    }

    function verifySixDigitCode() {
      const input = document.getElementById("sixDigitInput");
      const feedback = document.getElementById("sixDigitFeedback");
      if (!input || !feedback) return;

      const entered = input.value.trim();
      if (!entered) {
        feedback.textContent = "⚠️ Please enter the 6-digit code.";
        feedback.style.color = "var(--warn, #b45f06)";
        return;
      }
      if (entered.length < 6) {
        feedback.textContent = "⚠️ Code must be exactly 6 digits.";
        feedback.style.color = "var(--warn, #b45f06)";
        return;
      }

      if (entered === currentSixDigitCode) {
        feedback.textContent = "✅ Success: Code verified successfully!";
        feedback.style.color = "var(--ok, #0f8f5f)";
      } else {
        feedback.textContent = "❌ Error: Code does not match the 6-digit code displayed at the top.";
        feedback.style.color = "#b00020";
      }
    }

    const regenBtn = document.getElementById("regenSixDigitCode");
    if (regenBtn) {
      regenBtn.addEventListener("click", () => {
        const newCode = generateSixDigitCode();
        showCodeNotice("New 6-digit code generated: " + newCode);
        const feedback = document.getElementById("sixDigitFeedback");
        if (feedback) feedback.textContent = "";
      });
    }

    const copyBtn = document.getElementById("copySixDigitCode");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        if (!currentSixDigitCode) return;
        try {
          await navigator.clipboard.writeText(currentSixDigitCode);
          showCodeNotice("Code " + currentSixDigitCode + " copied to clipboard!");
        } catch (err) {
          showCodeNotice("Code: " + currentSixDigitCode);
        }
      });
    }

    const verifyBtn = document.getElementById("verifySixDigitBtn");
    if (verifyBtn) verifyBtn.addEventListener("click", verifySixDigitCode);

    const clearBtn = document.getElementById("clearSixDigitBtn");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        const input = document.getElementById("sixDigitInput");
        if (input) {
          input.value = "";
          input.focus();
        }
        const feedback = document.getElementById("sixDigitFeedback");
        if (feedback) feedback.textContent = "";
      });
    }

    const codeInp = document.getElementById("sixDigitInput");
    if (codeInp) {
      codeInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") verifySixDigitCode();
      });
      codeInp.addEventListener("input", (e) => {
        e.target.value = e.target.value.replace(/\\D/g, "").slice(0, 6);
      });
    }

    initSixDigitCode();
"""

# Insert top section
if '<div class="wrap">' in content:
    content = content.replace('<div class="wrap">', top_html, 1)
else:
    content = content.replace('<body>', '<body>\n' + top_html, 1)

# Insert bottom section
if '<div id="notificationBox">' in content:
    content = content.replace('<div id="notificationBox">', bottom_html + '\n    <div id="notificationBox">', 1)
elif '</div>\n  <script>' in content:
    content = content.replace('</div>\n  <script>', bottom_html + '\n  </div>\n  <script>', 1)
else:
    content = content.replace('</script>', bottom_html + '\n</script>', 1)

# Insert JS before closing script tag
if '</script>' in content:
    content = content.replace('</script>', js_code + '\n  </script>', 1)

with open(target, "w", encoding="utf-8") as f:
    f.write(content)

print("[SUCCESS] Dashboard patched with 6-digit code (top) and verification section (bottom)!")
