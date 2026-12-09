const { badRequest } = require("./errors");

function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    throw badRequest("Validation failed", { details });
  }
  return result.data;
}

module.exports = { parse };
