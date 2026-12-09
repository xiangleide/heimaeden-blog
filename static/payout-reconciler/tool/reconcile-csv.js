(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PayoutCsvEngine = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ZERO_DECIMAL_CURRENCIES = new Set([
    "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA",
    "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
  ]);
  const THREE_DECIMAL_CURRENCIES = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);

  function getMinorExponent(currency) {
    const code = String(currency || "USD").trim().toUpperCase();
    if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
    if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
    return 2;
  }

  /**
   * Parse decimal currency string to BigInt minor units without float math.
   * Supports optional currency symbols, commas, leading +/-, and accounting parentheses e.g. ($10.50).
   */
  function parseMoneyToMinor(raw, exponent) {
    if (raw === null || raw === undefined) return 0n;
    let str = String(raw).trim();
    if (!str) return 0n;

    let parenNeg = false;
    if (str.startsWith("(") && str.endsWith(")")) {
      parenNeg = true;
      str = str.slice(1, -1).trim();
    }

    const cleaned = str.replace(/,/g, "").replace(/^[^0-9+-]+/, "");
    if (!cleaned) return 0n;

    const match = cleaned.match(/^([+-]?)[^0-9.+-]*(\d+)(?:\.(\d+))?$/);
    if (!match) return 0n;

    const sign = parenNeg || match[1] === "-" ? -1n : 1n;
    const whole = match[2];
    const frac = match[3] || "";
    const paddedFrac =
      exponent === 0
        ? ""
        : frac.length >= exponent
          ? frac.slice(0, exponent)
          : frac.padEnd(exponent, "0");

    const combined = whole + paddedFrac;
    return sign * BigInt(combined || "0");
  }

  function isValidMoneyInput(raw) {
    if (raw === null || raw === undefined) return false;
    let str = String(raw).trim();
    if (!str) return false;
    if (str.startsWith("(") && str.endsWith(")")) {
      str = str.slice(1, -1).trim();
    }
    const cleaned = str.replace(/,/g, "").replace(/^[^0-9+-]+/, "");
    return /^([+-]?)[^0-9.+-]*(\d+)(?:\.(\d+))?$/.test(cleaned);
  }

  function compareBankDeposit(ledgerNetStr, expectedDepositStr, exponent) {
    if (!isValidMoneyInput(expectedDepositStr)) return null;
    const exp = typeof exponent === "number" ? exponent : 2;
    const ledgerMinor = parseMoneyToMinor(ledgerNetStr, exp);
    const expectedMinor = parseMoneyToMinor(expectedDepositStr, exp);
    const diffMinor = ledgerMinor - expectedMinor;
    return {
      expectedDeposit: formatMinor(expectedMinor, exp),
      diff: formatMinor(diffMinor, exp),
      isReconciled: diffMinor === 0n,
    };
  }

  function formatMinor(minor, exponent) {
    const value = BigInt(minor);
    const isNeg = value < 0n;
    const abs = isNeg ? -value : value;
    if (exponent === 0) {
      return (isNeg ? "-" : "") + abs.toString();
    }
    const str = abs.toString().padStart(exponent + 1, "0");
    const intPart = str.slice(0, str.length - exponent);
    const fracPart = str.slice(str.length - exponent);
    return (isNeg ? "-" : "") + intPart + "." + fracPart;
  }

  /**
   * RFC 4180 CSV parser supporting quoted fields, embedded commas, and escaped quotes.
   */
  function parseCsvText(text) {
    const input = String(text || "").replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (inQuotes) {
        if (ch === '"') {
          if (input[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && input[i + 1] === "\n") {
          i++;
        }
        row.push(field);
        if (row.some((cell) => cell.trim() !== "")) {
          rows.push(row);
        }
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) {
        rows.push(row);
      }
    }

    return rows;
  }

  function normalizeHeader(h) {
    return String(h || "")
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ");
  }

  function classifyBucket(rawType) {
    const t = String(rawType || "").trim().toLowerCase();
    if (!t) return "OTHER_ADJUSTMENT";
    if (t === "transfer" || t === "payout" || t === "bank_transfer") return "TRANSFER";
    if (t.includes("chargeback") || t.includes("dispute")) return "ADJUSTMENTS";
    if (t.includes("charge") || t === "sale") return "CHARGES";
    if (t.includes("refund")) return "REFUNDS";
    if (t.includes("reserve")) return "RESERVED_FUNDS";
    if (t.includes("retry") || t.includes("retried") || t.includes("payout_failure")) {
      return "RETRIED_PAYOUTS";
    }
    if (t.includes("capital")) return "CAPITAL_ADVANCE";
    if (t.includes("adjust") || t.includes("dispute") || t.includes("fee") || t.includes("tax")) {
      return "ADJUSTMENTS";
    }
    return "OTHER_ADJUSTMENT";
  }

  const BUCKET_LABELS = {
    CHARGES: "Charges",
    REFUNDS: "Refunds",
    ADJUSTMENTS: "Adjustments & Disputes",
    RESERVED_FUNDS: "Reserved Funds",
    RETRIED_PAYOUTS: "Retried Payouts",
    CAPITAL_ADVANCE: "Shopify Capital",
    OTHER_ADJUSTMENT: "Other Adjustments",
  };

  function createEmptyBuckets() {
    const out = {};
    for (const key of Object.keys(BUCKET_LABELS)) {
      out[key] = { key, label: BUCKET_LABELS[key], count: 0, gross: 0n, fee: 0n, net: 0n };
    }
    return out;
  }

  function summarizePayoutCsv(csvText, options) {
    const opts = options || {};
    const rows = parseCsvText(csvText);
    if (rows.length < 2) {
      throw new Error("CSV file appears empty or missing data rows.");
    }

    const headers = rows[0].map(normalizeHeader);
    const colIndex = (candidates) => {
      for (const name of candidates) {
        const idx = headers.indexOf(name);
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const idxType = colIndex(["type", "transaction type", "balance transaction type"]);
    const idxAmount = colIndex(["amount", "gross", "gross amount", "total"]);
    const idxFee = colIndex(["fee", "fees", "processing fee", "processing fees"]);
    const idxNet = colIndex(["net", "net amount", "net payout"]);
    const idxCurrency = colIndex(["currency", "presentment currency", "payout currency"]);
    const idxPayoutId = colIndex(["payout id", "payout", "payout number", "payout reference"]);
    const idxPayoutDate = colIndex(["payout date", "available on", "transaction date", "date"]);

    if (idxType === -1 || idxNet === -1) {
      throw new Error(
        "Missing required Shopify Payout CSV columns. Expected at least 'Type' and 'Net' headers."
      );
    }

    const firstDataCurrency =
      idxCurrency !== -1 && rows[1][idxCurrency] ? rows[1][idxCurrency].trim().toUpperCase() : "USD";
    const exponent = getMinorExponent(firstDataCurrency);

    const overallBuckets = createEmptyBuckets();
    const payoutsMap = new Map();

    let nonTransferCount = 0;
    let transferRowCount = 0;
    let totalGross = 0n;
    let totalFee = 0n;
    let totalNet = 0n;
    let totalTransferNet = 0n;

    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      const rawType = cells[idxType] || "";
      const bucketKey = classifyBucket(rawType);
      const payoutId =
        idxPayoutId !== -1 && cells[idxPayoutId] && cells[idxPayoutId].trim()
          ? cells[idxPayoutId].trim()
          : "Unassigned";
      const payoutDate =
        idxPayoutDate !== -1 && cells[idxPayoutDate] ? cells[idxPayoutDate].trim().slice(0, 10) : "";

      const grossMinor = idxAmount !== -1 ? parseMoneyToMinor(cells[idxAmount], exponent) : 0n;
      const feeMinor = idxFee !== -1 ? parseMoneyToMinor(cells[idxFee], exponent) : 0n;
      const netMinor = parseMoneyToMinor(cells[idxNet], exponent);

      if (!payoutsMap.has(payoutId)) {
        payoutsMap.set(payoutId, {
          payoutId,
          payoutDate,
          nonTransferCount: 0,
          transferCount: 0,
          ledgerNet: 0n,
          transferNet: 0n,
          buckets: createEmptyBuckets(),
        });
      }
      const payoutGroup = payoutsMap.get(payoutId);
      if (!payoutGroup.payoutDate && payoutDate) {
        payoutGroup.payoutDate = payoutDate;
      }

      if (bucketKey === "TRANSFER") {
        transferRowCount++;
        totalTransferNet += netMinor;
        payoutGroup.transferCount++;
        payoutGroup.transferNet += netMinor;
        continue;
      }

      nonTransferCount++;
      totalGross += grossMinor;
      totalFee += feeMinor;
      totalNet += netMinor;

      const ob = overallBuckets[bucketKey];
      ob.count++;
      ob.gross += grossMinor;
      ob.fee += feeMinor;
      ob.net += netMinor;

      const pb = payoutGroup.buckets[bucketKey];
      pb.count++;
      pb.gross += grossMinor;
      pb.fee += feeMinor;
      pb.net += netMinor;
      payoutGroup.nonTransferCount++;
      payoutGroup.ledgerNet += netMinor;
    }

    const payouts = Array.from(payoutsMap.values()).map((p) => {
      // Shopify transfer rows are typically negative (-payoutNet); compare ledgerNet + transferNet === 0
      const hasTransfer = p.transferCount > 0;
      const bankDeposit = hasTransfer ? -p.transferNet : null;
      const diff = hasTransfer ? p.ledgerNet - bankDeposit : null;
      return {
        payoutId: p.payoutId,
        payoutDate: p.payoutDate,
        nonTransferCount: p.nonTransferCount,
        transferCount: p.transferCount,
        ledgerNet: formatMinor(p.ledgerNet, exponent),
        bankDeposit: bankDeposit !== null ? formatMinor(bankDeposit, exponent) : null,
        diff: diff !== null ? formatMinor(diff, exponent) : null,
        isReconciled: diff !== null ? diff === 0n : null,
      };
    });

    const totalNetFormatted = formatMinor(totalNet, exponent);
    let anchorSource = "none";
    let bankDepositFormatted = null;
    let diffFormatted = null;
    let isReconciled = null;

    if (transferRowCount > 0) {
      const overallBankDeposit = -totalTransferNet;
      const overallDiff = totalNet - overallBankDeposit;
      anchorSource = "transfer_row";
      bankDepositFormatted = formatMinor(overallBankDeposit, exponent);
      diffFormatted = formatMinor(overallDiff, exponent);
      isReconciled = overallDiff === 0n;
    } else if (opts.expectedBankDeposit !== undefined && isValidMoneyInput(opts.expectedBankDeposit)) {
      const manual = compareBankDeposit(totalNetFormatted, opts.expectedBankDeposit, exponent);
      if (manual) {
        anchorSource = "manual_input";
        bankDepositFormatted = manual.expectedDeposit;
        diffFormatted = manual.diff;
        isReconciled = manual.isReconciled;
      }
    }

    return {
      currency: firstDataCurrency,
      exponent,
      nonTransferCount,
      transferRowCount,
      anchorSource,
      totalGross: formatMinor(totalGross, exponent),
      totalFee: formatMinor(totalFee, exponent),
      totalNet: totalNetFormatted,
      bankDeposit: bankDepositFormatted,
      diff: diffFormatted,
      isReconciled,
      buckets: Object.values(overallBuckets).map((b) => ({
        key: b.key,
        label: b.label,
        count: b.count,
        gross: formatMinor(b.gross, exponent),
        fee: formatMinor(b.fee, exponent),
        net: formatMinor(b.net, exponent),
      })),
      payouts,
    };
  }

  function sanitizeCsvTextCell(value) {
    const str = String(value === null || value === undefined ? "" : value);
    const trimmedStart = str;
    const isNumericNegative = /^-\d+(\.\d+)?$/.test(trimmedStart);
    const needsFormulaGuard =
      /^[=+@\t\r]/.test(trimmedStart) || (trimmedStart.startsWith("-") && !isNumericNegative);
    const guarded = needsFormulaGuard ? "'" + str : str;
    if (/[",\r\n]/.test(guarded)) {
      return '"' + guarded.replace(/"/g, '""') + '"';
    }
    return guarded;
  }

  function buildSummaryCsv(result) {
    const lines = [];
    lines.push(["Section", "Bucket / Payout ID", "Date", "Count", "Gross", "Fee", "Net", "Currency"].join(","));
    for (const b of result.buckets) {
      lines.push(
        [
          "Layer 1 Summary",
          sanitizeCsvTextCell(b.label),
          "",
          String(b.count),
          b.gross,
          b.fee,
          b.net,
          sanitizeCsvTextCell(result.currency),
        ].join(",")
      );
    }
    lines.push(
      [
        "Layer 1 Total",
        "Total Non-Transfer Ledger Net",
        "",
        String(result.nonTransferCount),
        result.totalGross,
        result.totalFee,
        result.totalNet,
        sanitizeCsvTextCell(result.currency),
      ].join(",")
    );
    for (const p of result.payouts) {
      lines.push(
        [
          "Payout Breakdown",
          sanitizeCsvTextCell(p.payoutId),
          sanitizeCsvTextCell(p.payoutDate),
          String(p.nonTransferCount),
          "",
          "",
          p.ledgerNet,
          sanitizeCsvTextCell(result.currency),
        ].join(",")
      );
    }
    return lines.join("\r\n") + "\r\n";
  }

  return {
    getMinorExponent,
    parseMoneyToMinor,
    isValidMoneyInput,
    compareBankDeposit,
    formatMinor,
    parseCsvText,
    classifyBucket,
    summarizePayoutCsv,
    sanitizeCsvTextCell,
    buildSummaryCsv,
  };
});
