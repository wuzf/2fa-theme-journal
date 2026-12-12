export const theme = {
  themeApiVersion: 2,
  kind: "app",
  sdkApiVersion: 1,
  id: "journal-for-2fa",
  name: "Journal",
  version: "1.0.1",
  author: "2FA Theme Contributors",
  description:
    "A travel-journal authenticator: kraft cover, dotted pages, washi tape and a postmark stamp around every code.",
  entry: "src/theme.js",
  preview: "preview.webp",
  styles: [
    "src/styles/fonts.css",
    "src/styles/tokens.css",
    "src/styles/components.css",
    "src/styles/application.css",
  ],
  capabilities: ["accounts", "host-flows", "preferences"],
  settings: [
    {
      key: "density",
      type: "select",
      label: "信息密度 / Density",
      default: "comfortable",
      options: [
        { value: "comfortable", label: "舒适 / Comfortable" },
        { value: "compact", label: "紧凑 / Compact" },
      ],
    },
    {
      key: "showOverview",
      type: "boolean",
      label: "总览便签 / Overview",
      default: true,
    },
    {
      key: "handwriting",
      type: "boolean",
      label: "手写字体 / Handwriting",
      default: true,
    },
    {
      key: "stampInk",
      type: "select",
      label: "印泥 / Stamp ink",
      default: "postmark",
      options: [
        { value: "postmark", label: "邮戳红 / Postmark red" },
        { value: "pine", label: "松墨绿 / Pine green" },
        { value: "walnut", label: "胡桃棕 / Walnut brown" },
      ],
    },
    {
      key: "pageRuling",
      type: "select",
      label: "内页 / Page ruling",
      default: "dots",
      options: [
        { value: "dots", label: "点阵 / Dot grid" },
        { value: "blank", label: "空白 / Blank" },
      ],
    },
    {
      key: "paperDecorations",
      type: "boolean",
      label: "胶带与印章 / Tape and stamps",
      default: true,
    },
  ],
};
