(() => {
  const workspace = document.getElementById("workspace");
  const action = document.getElementById("save-workspace");
  const status = document.getElementById("workspace-state");
  const saveLabel = action.textContent;
  let used = false;
  action.hidden = false;
  action.onclick = () => {
    workspace.hidden = !workspace.hidden;
    status.textContent = workspace.hidden
      ? "Window closed. Client A Store Ops is saved with 2 groups and 6 tabs."
      : "Restored all 6 tabs with their original groups and colors.";
    action.textContent = workspace.hidden ? "Restore workspace" : saveLabel;
    if (!used) window.studioCount?.("workspace");
    used = true;
  };
})();
