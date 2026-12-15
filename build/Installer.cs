using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace CentralCatalogoInstaller {
  static class Program {
    [STAThread]
    static void Main() {
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      Application.Run(new InstallerForm());
    }
  }

  public class InstallerForm : Form {
    const string APP_VERSION = "1.5.0";
    const string APP_NAME = "Central Catálago";
    const string EXE_NAME = "Central Catálago.exe";

    RadioButton rbInstall, rbUpdate, rbRepair;
    TextBox txtPath;
    Button btnBrowse, btnCancel, btnInstall;
    CheckBox chkDesktop, chkLaunch, chkTerms;
    ProgressBar progress;
    Label lblStatus;
    bool busy = false;

    public InstallerForm() {
      Text = "Instalador · " + APP_NAME + " v" + APP_VERSION;
      ClientSize = new Size(680, 520);
      FormBorderStyle = FormBorderStyle.FixedDialog;
      MaximizeBox = false;
      StartPosition = FormStartPosition.CenterScreen;
      BackColor = Color.White;
      Font = new Font("Segoe UI", 9.5f);
      try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

      // Header Banner
      var header = new Panel { Dock = DockStyle.Top, Height = 98 };
      header.Paint += (s, e) => {
        using (var br = new LinearGradientBrush(header.ClientRectangle, Color.FromArgb(9, 20, 40), Color.FromArgb(15, 42, 84), 0f)) {
          e.Graphics.FillRectangle(br, header.ClientRectangle);
        }
      };
      var logoBox = new PictureBox { Location = new Point(22, 20), Size = new Size(58, 58), SizeMode = PictureBoxSizeMode.Zoom, BackColor = Color.FromArgb(24, 48, 86) };
      try {
        using (var ms = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png")) {
          if (ms != null) logoBox.Image = Image.FromStream(ms);
        }
      } catch { }
      var lblTitle = new Label { Text = APP_NAME + " · Versão " + APP_VERSION, ForeColor = Color.White, BackColor = Color.Transparent, Font = new Font("Segoe UI", 16f, FontStyle.Bold), Location = new Point(94, 21), AutoSize = true };
      var lblSub = new Label { Text = "Assistente de instalação para Windows (64 bits)", ForeColor = Color.FromArgb(203, 213, 225), BackColor = Color.Transparent, Font = new Font("Segoe UI", 9.5f), Location = new Point(96, 54), AutoSize = true };
      header.Controls.AddRange(new Control[] { logoBox, lblTitle, lblSub });
      Controls.Add(header);

      // Operação Card
      var opPanel = new Panel { Location = new Point(26, 118), Size = new Size(628, 72), BackColor = Color.FromArgb(248, 250, 252) };
      opPanel.Paint += (s, e) => {
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        using (var pen = new Pen(Color.FromArgb(226, 232, 240))) {
          e.Graphics.DrawRectangle(pen, 0, 0, opPanel.Width - 1, opPanel.Height - 1);
        }
      };
      var lblOp = new Label { Text = "OPERAÇÃO", ForeColor = Color.FromArgb(37, 99, 235), Font = new Font("Segoe UI", 8.5f, FontStyle.Bold), Location = new Point(14, 10), AutoSize = true };
      rbInstall = new RadioButton { Text = "Instalar", Location = new Point(16, 36), AutoSize = true };
      rbUpdate = new RadioButton { Text = "Atualizar versão", Location = new Point(140, 36), AutoSize = true };
      rbRepair = new RadioButton { Text = "Reparar instalação", Location = new Point(300, 36), AutoSize = true };
      rbInstall.CheckedChanged += UpdateBtnText;
      rbUpdate.CheckedChanged += UpdateBtnText;
      rbRepair.CheckedChanged += UpdateBtnText;
      opPanel.Controls.AddRange(new Control[] { lblOp, rbInstall, rbUpdate, rbRepair });
      Controls.Add(opPanel);

      // Pasta de instalação
      var lblPath = new Label { Text = "Pasta onde será instalado:", Font = new Font("Segoe UI", 9.5f, FontStyle.Bold), Location = new Point(26, 206), AutoSize = true };
      string defDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "CentralCatalogo");
      txtPath = new TextBox { Text = defDir, Location = new Point(26, 232), Size = new Size(510, 28), Font = new Font("Segoe UI", 10f) };
      btnBrowse = new Button { Text = "Procurar...", Location = new Point(544, 231), Size = new Size(110, 30), Font = new Font("Segoe UI", 9.5f, FontStyle.Bold), FlatStyle = FlatStyle.System };
      btnBrowse.Click += (s, e) => {
        using (var fbd = new FolderBrowserDialog { SelectedPath = txtPath.Text, Description = "Escolha a pasta de instalação:" }) {
          if (fbd.ShowDialog() == DialogResult.OK) txtPath.Text = fbd.SelectedPath;
        }
      };
      Controls.AddRange(new Control[] { lblPath, txtPath, btnBrowse });

      // Checkboxes
      chkDesktop = new CheckBox { Text = "Criar atalho na Área de Trabalho", Checked = true, Location = new Point(28, 276), AutoSize = true };
      chkLaunch = new CheckBox { Text = "Executar o " + APP_NAME + " ao concluir", Checked = true, Location = new Point(28, 302), AutoSize = true };
      chkTerms = new CheckBox { Text = "Li e concordo com os Termos de Uso e Privacidade", Checked = true, Location = new Point(28, 328), AutoSize = true };
      var lnkTerms = new LinkLabel { Text = "Ler Termos", Location = new Point(360, 330), AutoSize = true };
      lnkTerms.Click += (s, e) => ShowTerms();
      chkTerms.CheckedChanged += (s, e) => { if (!busy) btnInstall.Enabled = chkTerms.Checked; };
      Controls.AddRange(new Control[] { chkDesktop, chkLaunch, chkTerms, lnkTerms });

      // Progress & status
      progress = new ProgressBar { Location = new Point(26, 368), Size = new Size(628, 16), Minimum = 0, Maximum = 100 };
      lblStatus = new Label { Text = "Pronto para instalar.", ForeColor = Color.FromArgb(71, 85, 105), Location = new Point(26, 392), Size = new Size(628, 22) };
      Controls.AddRange(new Control[] { progress, lblStatus });

      // Footer
      var footer = new Panel { Dock = DockStyle.Bottom, Height = 64, BackColor = Color.FromArgb(248, 250, 252) };
      footer.Paint += (s, e) => {
        using (var pen = new Pen(Color.FromArgb(226, 232, 240))) e.Graphics.DrawLine(pen, 0, 0, footer.Width, 0);
      };
      btnCancel = new Button { Text = "Cancelar", Location = new Point(404, 14), Size = new Size(116, 36), BackColor = Color.White, FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9.5f, FontStyle.Bold) };
      btnCancel.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
      btnCancel.Click += (s, e) => { if (!busy) Close(); };

      btnInstall = new Button { Text = "Instalar", Location = new Point(530, 14), Size = new Size(124, 36), BackColor = Color.FromArgb(29, 78, 216), ForeColor = Color.White, FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9.5f, FontStyle.Bold) };
      btnInstall.FlatAppearance.BorderSize = 0;
      btnInstall.Click += async (s, e) => await RunInstall();
      footer.Controls.AddRange(new Control[] { btnCancel, btnInstall });
      Controls.Add(footer);

      DetectExisting(defDir);
    }

    void DetectExisting(string defDir) {
      string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
      bool found = File.Exists(Path.Combine(defDir, EXE_NAME))
        || Directory.Exists(Path.Combine(local, "Programs", "Central Catálago"))
        || Directory.Exists(Path.Combine(local, "Programs", "Central Catalogo"))
        || Directory.Exists(Path.Combine(local, "Programs", "gerador-catalogo"));
      if (found) rbUpdate.Checked = true; else rbInstall.Checked = true;
    }

    void UpdateBtnText(object s, EventArgs e) {
      if (rbUpdate.Checked) btnInstall.Text = "Atualizar";
      else if (rbRepair.Checked) btnInstall.Text = "Reparar";
      else btnInstall.Text = "Instalar";
    }

    void ShowTerms() {
      MessageBox.Show(
        "TERMOS DE USO, PRIVACIDADE E SEGURANÇA — CENTRAL CATÁLOGO\n\n" +
        "1. Licença de Uso: Software destinado à criação e exportação de catálogos comerciais em PDF.\n" +
        "2. Privacidade: Todos os catálogos, planilhas e imagens ficam salvos exclusivamente no seu computador.\n" +
        "3. Segurança: O aplicativo executa com isolamento de contexto, backups diários automáticos e atualizações oficiais via GitHub.\n" +
        "4. Conteúdo: O usuário é responsável pelas imagens e informações inseridas nos catálogos.\n" +
        "5. Suporte: Alexandro F. Santos (Alexandro1334@gmail.com).",
        "Termos de Uso", MessageBoxButtons.OK, MessageBoxIcon.Information
      );
    }

    async Task RunInstall() {
      string targetDir = txtPath.Text.Trim();
      if (string.IsNullOrEmpty(targetDir)) return;
      busy = true;
      btnInstall.Enabled = false; btnCancel.Enabled = false; btnBrowse.Enabled = false; txtPath.Enabled = false;
      rbInstall.Enabled = false; rbUpdate.Enabled = false; rbRepair.Enabled = false;

      try {
        lblStatus.Text = "Encerrando instâncias abertas...";
        progress.Value = 5;
        await Task.Run(() => {
          foreach (var p in Process.GetProcessesByName("Central Catálago")) {
            try { p.Kill(); p.WaitForExit(3000); } catch { }
          }
          foreach (var p in Process.GetProcessesByName("Central Catalogo")) {
            try { p.Kill(); p.WaitForExit(3000); } catch { }
          }
        });

        lblStatus.Text = "Preservando e migrando dados existentes...";
        progress.Value = 12;
        await Task.Run(() => MigrateUserData());

        lblStatus.Text = "Extraindo arquivos para " + targetDir + "...";
        await Task.Run(() => {
          Directory.CreateDirectory(targetDir);
          using (var ms = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip")) {
            using (var zip = new ZipArchive(ms, ZipArchiveMode.Read)) {
              int total = zip.Entries.Count, cur = 0;
              foreach (var entry in zip.Entries) {
                cur++;
                string destPath = Path.Combine(targetDir, entry.FullName.Replace('/', Path.DirectorySeparatorChar));
                if (string.IsNullOrEmpty(entry.Name)) {
                  Directory.CreateDirectory(destPath);
                } else {
                  Directory.CreateDirectory(Path.GetDirectoryName(destPath));
                  entry.ExtractToFile(destPath, true);
                }
                if (cur % 15 == 0 || cur == total) {
                  int pct = 15 + (int)(cur * 75.0 / Math.Max(1, total));
                  Invoke((Action)(() => { progress.Value = Math.Min(90, pct); lblStatus.Text = "Instalando arquivos... (" + cur + "/" + total + ")"; }));
                }
              }
            }
          }
        });

        lblStatus.Text = "Criando atalhos e registro do Windows...";
        progress.Value = 95;
        string exePath = Path.Combine(targetDir, EXE_NAME);
        await Task.Run(() => {
          string startMenu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms), APP_NAME + ".lnk");
          CreateShortcut(startMenu, exePath, targetDir);
          if (chkDesktop.Checked) {
            string desk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory), APP_NAME + ".lnk");
            CreateShortcut(desk, exePath, targetDir);
          }
          RegisterUninstall(targetDir, exePath);
        });

        progress.Value = 100;
        lblStatus.Text = "Concluído com sucesso!";
        if (chkLaunch.Checked && File.Exists(exePath)) {
          Process.Start(new ProcessStartInfo(exePath) { WorkingDirectory = targetDir });
        }
        Close();
      } catch (Exception ex) {
        MessageBox.Show("Erro durante a instalação:\n" + ex.Message, "Erro", MessageBoxButtons.OK, MessageBoxIcon.Error);
        busy = false;
        btnInstall.Enabled = true; btnCancel.Enabled = true; btnBrowse.Enabled = true; txtPath.Enabled = true;
        rbInstall.Enabled = true; rbUpdate.Enabled = true; rbRepair.Enabled = true;
        lblStatus.Text = "Falha na instalação.";
      }
    }

    static void MigrateUserData() {
      string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
      string newData = Path.Combine(appData, APP_NAME);
      Directory.CreateDirectory(newData);
      string[] olds = { "gerador-catalogo", "Gerador de Catalogo", "Central Catalogo" };
      foreach (var old in olds) {
        string oldDir = Path.Combine(appData, old);
        if (!Directory.Exists(oldDir)) continue;
        CopyDirIfMissing(oldDir, newData);
      }
      string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
      string newImgs = Path.Combine(docs, APP_NAME, "Imagens");
      string oldImgs = Path.Combine(docs, "Gerador de Catalogo", "Imagens");
      if (Directory.Exists(oldImgs)) CopyDirIfMissing(oldImgs, newImgs);
      string oldImgs2 = Path.Combine(docs, "Central Catalogo", "Imagens");
      if (Directory.Exists(oldImgs2)) CopyDirIfMissing(oldImgs2, newImgs);
    }

    static void CopyDirIfMissing(string src, string dst) {
      Directory.CreateDirectory(dst);
      foreach (var f in Directory.GetFiles(src)) {
        string df = Path.Combine(dst, Path.GetFileName(f));
        if (!File.Exists(df)) File.Copy(f, df, false);
      }
      foreach (var d in Directory.GetDirectories(src)) {
        if (Path.GetFileName(d).Equals("Cache", StringComparison.OrdinalIgnoreCase)) continue;
        CopyDirIfMissing(d, Path.Combine(dst, Path.GetFileName(d)));
      }
    }

    static void CreateShortcut(string lnkPath, string target, string workDir) {
      Type t = Type.GetTypeFromProgID("WScript.Shell");
      dynamic shell = Activator.CreateInstance(t);
      dynamic sc = shell.CreateShortcut(lnkPath);
      sc.TargetPath = target;
      sc.WorkingDirectory = workDir;
      sc.IconLocation = target + ",0";
      sc.Save();
    }

    static void RegisterUninstall(string targetDir, string exePath) {
      string uninstBat = Path.Combine(targetDir, "uninstall.cmd");
      File.WriteAllText(uninstBat,
        "@echo off\r\ntaskkill /F /IM \"Central Catálago.exe\" >nul 2>&1\r\n" +
        "del /F /Q \"%PUBLIC%\\Desktop\\" + APP_NAME + ".lnk\" >nul 2>&1\r\n" +
        "del /F /Q \"%ProgramData%\\Microsoft\\Windows\\Start Menu\\Programs\\" + APP_NAME + ".lnk\" >nul 2>&1\r\n" +
        "reg delete \"HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\CentralCatalogo\" /f >nul 2>&1\r\n" +
        "start /B cmd /c \"ping -n 2 127.0.0.1 >nul & rmdir /S /Q \\\"" + targetDir + "\\\"\"\r\n");
      using (var key = Registry.LocalMachine.CreateSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\CentralCatalogo")) {
        key.SetValue("DisplayName", APP_NAME);
        key.SetValue("DisplayVersion", APP_VERSION);
        key.SetValue("Publisher", "Alexandro F. Santos");
        key.SetValue("DisplayIcon", exePath);
        key.SetValue("InstallLocation", targetDir);
        key.SetValue("UninstallString", "\"" + uninstBat + "\"");
        key.SetValue("NoModify", 1);
        key.SetValue("NoRepair", 0);
      }
    }
  }
}
