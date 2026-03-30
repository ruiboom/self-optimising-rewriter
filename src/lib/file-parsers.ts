import Papa from "papaparse";

export async function parseFile(
  buffer: Buffer,
  filename: string
): Promise<string> {
  const ext = filename.split(".").pop()?.toLowerCase();

  switch (ext) {
    case "csv": {
      const text = buffer.toString("utf-8");
      const result = Papa.parse(text, { header: true });
      return result.data
        .map((row) => Object.values(row as Record<string, unknown>).join(" | "))
        .join("\n");
    }
    case "txt":
    case "md":
      return buffer.toString("utf-8");
    case "docx": {
      const mammoth = await import("mammoth");
      const result = await mammoth.default.extractRawText({ buffer });
      return result.value;
    }
    case "xlsx":
    case "xls": {
      // Dynamic import to avoid localStorage issues at module load
      const ExcelJS = (await import("exceljs")).default;
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const sheets: string[] = [];
      workbook.eachSheet((sheet) => {
        const rows: string[] = [];
        sheet.eachRow((row) => {
          const values = (row.values as (string | number | null)[]).slice(1);
          rows.push(values.map((v) => v ?? "").join(","));
        });
        sheets.push(`--- Sheet: ${sheet.name} ---\n${rows.join("\n")}`);
      });
      return sheets.join("\n\n");
    }
    default:
      return buffer.toString("utf-8");
  }
}
