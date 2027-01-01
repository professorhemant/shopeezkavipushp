/** Downloads an .xlsx with one tab per sheet. The library is large, so it loads only when used. */
export const exportExcel = async (fileName, sheets) => {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  sheets.forEach(({ name, rows }) => {
    const ws = XLSX.utils.json_to_sheet(rows)
    ws['!cols'] = Object.keys(rows[0] || {}).map((k) => ({
      wch: Math.min(45, Math.max(k.length, ...rows.map((r) => String(r[k] ?? '').length)) + 2),
    }))
    XLSX.utils.book_append_sheet(wb, ws, name)
  })
  XLSX.writeFile(wb, `${fileName}.xlsx`)
}
