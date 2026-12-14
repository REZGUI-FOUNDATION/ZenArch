// ZenArch icon launcher for Windows (P1-019). Windows Script Host JScript, run by wscript.exe, not by Node.
// wscript.exe is a windowed program with no console, so the icon opens no console window and no taskbar button.
// It starts its arguments (node, the CLI, --no-wait) with a hidden window and returns at once.
// Quoting follows the Windows command-line rules: backslashes are doubled before a quote and at the end.
function quote(a) {
  if (a !== "" && !/[\s"]/.test(a)) return a;
  return '"' + a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1") + '"';
}
var args = WScript.Arguments;
var parts = [];
for (var i = 0; i < args.length; i++) parts.push(quote(args.Item(i)));
if (parts.length > 0) new ActiveXObject("WScript.Shell").Run(parts.join(" "), 0, false);
