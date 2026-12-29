// 项目描述的文字, 英文原文

export default {
  help: {
    description: "project description",
    show: "show the details of the project",
    set: "change the title or description of the project",
    newTitle: "new title",
    newDescription: "new one-line description",
    materials: "list, add, modify, remove and move product materials by number",
    edit: "edit title, description and materials of project.json on a board (for user only)",
  },
  setNeedsChange: "project set needs -n <title> and/or -d <description>",
  emptyTitle: "Title is empty: -n <title>",
  emptyDescription: "Description is empty: -d <description>",
  editNeedsTerminal: "project edit requires an interactive terminal",
  subject: "Project",
  show: {
    productDocs: "product docs",
    noMaterials: "There is no material yet, using 'cairn project material add <source>' to add one",
  },
  editGuide: {
    title: "Project name",
    description: "One-line description of the project",
    materials: "Paths and links to product-level documents associated with the current project",
  },
} as const;
