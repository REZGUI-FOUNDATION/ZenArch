// ZenArch icon launcher for Windows (P1-019). Windows Script Host JScript, run by wscript.exe, not by Node.
// wscript.exe is a windowed program with no console, so the icon opens no console window and no taskbar button.
// It starts its arguments (node, the CLI, --no-wait) with a hidden window and returns at once.
var args = WScript.Arguments;
var line = "";
for (var i = 0; i < args.length; i++) {
  var a = args.Item(i);
  line += (i === 0 ? "" : " ") + (/[\s"]/.test(a) || a === "" ? '"' + a.replace(/"/g, '\\"') + '"' : a);
}
if (line !== "") new ActiveXObject("WScript.Shell").Run(line, 0, false);
