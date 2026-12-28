// oxlint's own import/exports-last rejects code after the exports, but still
// allows `export class Foo {}` as the last statement. This rejects that too.
const noInline = {
  meta: { type: 'suggestion', schema: [] },
  create: (context) => ({
    ExportNamedDeclaration(node) {
      if (node.declaration) {
        context.report({
          node,
          message: 'Export this at the end of the file: export { name };',
        });
      }
    },
  }),
};

const plugin = {
  meta: { name: 'exports-at-end' },
  rules: { 'no-inline': noInline },
};

export default plugin;
