export function serializeInitialKeyResults(formData: FormData) {
  return JSON.stringify(formData.getAll("krRow").map((row) => {
    const read = (field: string) => String(formData.get(`kr.${row}.${field}`) ?? "");
    const metricType = read("metricType");
    return {
      title: read("title"), metricType,
      unit: metricType === "boolean" ? "" : read("unit"),
      baselineValue: metricType === "boolean" ? 0 : Number(read("baselineValue")),
      targetValue: metricType === "boolean" ? 1 : Number(read("targetValue")),
      dueDate: read("dueDate"),
    };
  }));
}
