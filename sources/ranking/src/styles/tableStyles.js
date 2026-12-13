export const thStyle = {
  textAlign: "left",
  padding: "14px 12px",
  borderBottom: "2px solid #ff8b38",
  fontSize: 13,
  color: "#ffc58c",
  textTransform: "uppercase",
  letterSpacing: "1px",
  background: "#141416"
};

export const tdStyle = {
  padding: "12px",
  borderBottom: "1px solid rgba(255,139,56,0.15)",
  color: "#e6e3e1",
  background: "#202024"
};

export const menuBtn = {
  width: "100%",
  padding: "12px 14px",
  textAlign: "left",
  background: "#202024",
  color: "#e6e3e1",
  border: "1px solid #3B2A18",
  borderRadius: 10,
  cursor: "pointer",
  transition: "all .2s ease",
  fontWeight: 500,
  boxShadow: "inset 0 0 0 1px rgba(255,139,56,0.08)"
};

export const activeMenuBtn = {
  ...menuBtn,
  background:
    "linear-gradient(135deg, #ff8b38 0%, #ffc58c 100%)",
  color: "#111",
  border: "1px solid #ffc58c",
  fontWeight: 700,
  boxShadow:
    "0 0 16px rgba(255,139,56,.35)"
};