
const fs = require("node:fs");
const root = "D:/Duanthanhphat/";
const libPath = root+"quan-ly-nhan-su/src/features/lwr/lib/stress-release.ts";
let lib = fs.readFileSync(libPath,"utf8");
lib = lib.replace("    compressionBuffer, tensionBuffer, freeExtension, pullLength, cutGap,", `    // Workbook (2), sheet 60R2, R75:T78. Rows 1/2 retain joint resistance
    // through breathing length; row 3 intentionally excludes joint resistance.
    extensionChecks: [
      { label: "Đối chiếu 1", compression: compressionForce * ((compressionForce - i.jointResistance) / i.resistance) / (2 * ea) * 1000, tension: tensionForce * ((tensionForce - i.jointResistance) / i.resistance) / (2 * ea) * 1000 },
      { label: "Đối chiếu 2", compression: ((compressionForce - i.jointResistance) / i.resistance) * i.alpha * compressionDelta / 2 * 1000, tension: ((tensionForce - i.jointResistance) / i.resistance) * i.alpha * tensionDelta / 2 * 1000 },
      { label: "Đối chiếu 3 · bỏ qua lực cản mối nối", compression: ea * (i.alpha * compressionDelta) ** 2 / (2 * i.resistance) * 1000, tension: ea * (i.alpha * tensionDelta) ** 2 / (2 * i.resistance) * 1000 },
      { label: "TB 10015 · theo bảng tính", compression: compressionEnd, tension: tensionEnd },
    ],
    compressionDelta, tensionDelta,
    compressionBuffer, tensionBuffer, freeExtension, pullLength, cutGap,`);
fs.writeFileSync(libPath,lib);
const path = root+"quan-ly-nhan-su/src/features/lwr/components/track/StressReleaseCalculator.tsx";
let s=fs.readFileSync(path,"utf8");
s=s.replace('    ["Lực nhiệt kéo lớn nhất", result.tensionForce, "kN"],','    ["Độ giảm nhiệt độ lớn nhất", result.tensionDelta, "°C"],\n    ["Lực nhiệt kéo lớn nhất", result.tensionForce, "kN"],');
s=s.replace('    ["Lực nhiệt nén lớn nhất", result.compressionForce, "kN"],','    ["Độ tăng nhiệt độ lớn nhất", result.compressionDelta, "°C"],\n    ["Lực nhiệt nén lớn nhất", result.compressionForce, "kN"],');
s=s.replace('Số liệu tham khảo theo bảng tính 60R2 hiện có, với ray đệm dài 25 m. Chờ đối chiếu tài liệu bố trí vùng đệm bổ sung.', 'Nguồn: Tính toán giải toả ứng suất R2 (2), sheet Bảng tính mẫu 60R2. Ray đệm dài 25 m.');
s=s.replace('  const notices: string[] = [];',`  const gapRows = result ? [
    { label: "Ray dài – ray đệm 25 m", lower: result.longGapLower, upper: result.longGapUpper, suggested: "8–11 mm" },
    { label: "Ray đệm 25 m – ray đệm 25 m", lower: result.bufferGapLower, upper: result.bufferGapUpper, suggested: "6–13 mm" },
  ] : [];
  const notices: string[] = [];`);
s=s.replace('      ...notices.map(note => ["Ghi chú", note])];',`      ...(buffer ? [
        ["Đối chiếu giãn dài", "KÉO (mm)", "NÉN (mm)"],
        ...result.extensionChecks.map(row => [row.label, String(row.tension), String(row.compression)]),
        ["Bố trí tham khảo trong file", "Khe hở"],
        ...gapRows.map(row => [row.label, row.suggested]),
        ["Ghi chú đối chiếu", "Dòng 1 và 2 có xét lực cản mối nối qua chiều dài thở; dòng 3 bỏ qua lực cản mối nối."],
        ["Ghi chú bố trí", "Khoảng 8–11 mm và 6–13 mm là kết luận ghi sẵn trong file, không tự thay đổi theo đầu vào. Chưa xác nhận bố trí khi chuyển vị âm."],
      ] : []),
      ...notices.map(note => ["Ghi chú", note])];`);
s=s.replace('    <ResultTable title={buffer ? "Bố trí khe hở ray vùng đệm 25 m" : "Kết quả giải toả"} rows={rows} />', `    {buffer ? <>
      <section className="rounded-xl border bg-white p-4">
        <h3 className="mb-2 font-semibold text-blue-900">Bố trí khe hở ray vùng đệm 25 m</h3>
        <table className="w-full text-left text-xs sm:text-sm">
          <thead><tr><th className="py-2 pr-2">Vị trí</th><th className="p-2 text-right">Cận dưới (mm)</th><th className="p-2 text-right">Cận trên (mm)</th><th className="py-2 pl-2 text-right">Tham khảo trong file</th></tr></thead>
          <tbody>{gapRows.map(row => <tr key={row.label} className="border-t"><th className="py-2 pr-2 font-normal">{row.label}</th><td className="p-2 text-right">{format(row.lower)}</td><td className="p-2 text-right">{format(row.upper)}</td><td className="py-2 pl-2 text-right font-semibold">{row.suggested}</td></tr>)}</tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">Cận dưới xét nhiệt độ ray cao nhất; cận trên xét nhiệt độ ray thấp nhất. Khe hở phải nằm giữa hai cận.</p>
        <p className="mt-1 text-xs text-slate-500">Khoảng 8–11 mm và 6–13 mm là kết luận ghi sẵn trong file, không tự thay đổi theo đầu vào. Chưa xác nhận bố trí khi chuyển vị âm.</p>
        <p className="mt-2 text-sm">Khe hở cần kiểm tra: <b>{format(result.gapCheck)} mm</b> · Khe hở cấu tạo: <b>{format(input.structuralGap)} mm</b>.</p>
      </section>
      <section className="rounded-xl border bg-white p-4">
        <h3 className="mb-2 font-semibold text-blue-900">Bảng đối chiếu giãn dài · mẫu 60R2</h3>
        <table className="w-full text-left text-xs sm:text-sm">
          <thead><tr><th className="py-2 pr-2">Phương pháp đối chiếu</th><th className="p-2 text-right">KÉO (mm)</th><th className="py-2 pl-2 text-right">NÉN (mm)</th></tr></thead>
          <tbody>{result.extensionChecks.map(row => <tr key={row.label} className="border-t"><th className="py-2 pr-2 font-normal">{row.label}</th><td className="p-2 text-right">{format(row.tension)}</td><td className="py-2 pl-2 text-right">{format(row.compression)}</td></tr>)}</tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">Dòng 1 và 2 có xét lực cản mối nối qua chiều dài thở; dòng 3 bỏ qua lực cản mối nối. Các giá trị cập nhật theo thông số nhập.</p>
      </section>
    </> : <ResultTable title="Kết quả giải toả" rows={rows} />}`);
s=s.replace('>Giải toả ứng suất R2</h2>', '>Giải toả ứng suất R2</h2><p className="mt-1 text-sm font-medium text-emerald-700">Bảng tính mẫu 60R2</p>');
s=s.replace('padding: 1.3mm;', 'padding: 1mm;');
fs.writeFileSync(path,s);
