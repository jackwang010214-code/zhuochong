using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32;

[assembly: AssemblyTitle("工单风险桌宠安装向导")]
[assembly: AssemblyProduct("工单风险桌宠")]
[assembly: AssemblyCompany("RiskPet")]
[assembly: AssemblyVersion("0.9.7.0")]
[assembly: AssemblyFileVersion("0.9.7.0")]

internal static class Setup {
 const string Title = "工单风险桌宠 · 安装";
 const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
 static Window win;
 static bool preview, busy;
 static string installed, tempFolder;
 static Mutex mutex;
 static long required;
 static Dictionary<string, object> manifest;
 static string[] args;
 static T C<T>(string name) where T : class { return win.FindName(name) as T; }
 static byte[] Resource(string name) { using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream(name)) { if(input==null) throw new IOException("安装资源缺失："+name); using(var output=new MemoryStream()) {input.CopyTo(output);return output.ToArray();} } }
 static BitmapImage Bitmap(string name) {var image=new BitmapImage();image.BeginInit();image.CacheOption=BitmapCacheOption.OnLoad;image.StreamSource=new MemoryStream(Resource(name));image.EndInit();image.Freeze();return image;}
 static string Argument(string flag) {int index=Array.IndexOf(args,flag);return index>=0&&index+1<args.Length?args[index+1]:null;}
 [DllImport("user32.dll")] static extern IntPtr FindWindow(string cls,string title);
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
 [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window,int command);
 delegate bool EnumWindowCallback(IntPtr window, IntPtr parameter);
 [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowCallback callback,IntPtr param);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint pid);
 [STAThread] static int Main(string[] parameters) {
  args=parameters;
  if(Argument("--self-test")!=null) return SelfTest(Argument("--self-test"));
  if(Argument("--probe-backend")!=null) return Probe(Argument("--probe-backend"));
  bool created;
  mutex=new Mutex(true,@"Local\RiskPet.NativeSetup.SingleWindow",out created);
  if(!created) {var target=FindWindow(null,Title);if(target!=IntPtr.Zero){ShowWindow(target,9);SetForegroundWindow(target);}mutex.Dispose();return 0;}
  try {
   preview=args.Contains("--preview")||Argument("--smoke-ui")!=null;
   manifest=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(System.Text.Encoding.UTF8.GetString(Resource("manifest")));
   required=(long)(Convert.ToInt64(manifest["totalBytes"])*1.1);
   var app=new Application();
   win=(Window)XamlReader.Parse(System.Text.Encoding.UTF8.GetString(Resource("window")));
   win.Width=Math.Min(1080,SystemParameters.WorkArea.Width);win.Height=Math.Min(712,SystemParameters.WorkArea.Height);
   win.Icon=Bitmap("brand");C<Image>("Artwork").Source=Bitmap("art");C<Image>("Brand").Source=C<Image>("PanelBrand").Source=Bitmap("brand");
   C<Grid>("TitleBar").MouseLeftButtonDown+=(s,e)=>{if(e.ChangedButton==MouseButton.Left&&!(e.OriginalSource is Button)){try{win.DragMove();}catch{}}};
   C<Button>("Minimize").Click+=(s,e)=>win.WindowState=WindowState.Minimized;
   C<Button>("Close").Click+=(s,e)=>win.Close();
   win.Closing+=(s,e)=>{if(busy){e.Cancel=true;ShowNotice("正在安装，请等待安装结束后再关闭。");}};
   C<TextBox>("InstallPath").Text=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","risk-pet-app");
   C<TextBox>("InstallPath").TextChanged+=(s,e)=>RefreshSpace();
   C<Button>("Browse").Click+=(s,e)=>Browse();
   C<CheckBox>("Accept").Checked+=(s,e)=>C<Button>("Install").IsEnabled=true;
   C<CheckBox>("Accept").Unchecked+=(s,e)=>C<Button>("Install").IsEnabled=false;
   C<Button>("Terms").Click+=(s,e)=>Policy(false);C<Button>("Privacy").Click+=(s,e)=>Policy(true);
   C<Button>("Install").Click+=(s,e)=>Install();
   C<Button>("Retry").Click+=(s,e)=>Stage("welcome");
   C<Button>("Finish").Click+=(s,e)=>Finish(C<CheckBox>("LaunchNow").IsChecked==true);
   C<Button>("Later").Click+=(s,e)=>Finish(false);
   C<CheckBox>("LaunchNow").Checked+=(s,e)=>C<Button>("Finish").Content="立即启动    →";
   C<CheckBox>("LaunchNow").Unchecked+=(s,e)=>C<Button>("Finish").Content="完成安装";
   if(preview){C<TextBlock>("PreviewLabel").Visibility=Visibility.Visible;C<StackPanel>("PreviewNav").Visibility=Visibility.Visible;}
   string[] states={"welcome","installing","complete","error"};string[] buttons={"WelcomeDemo","InstallingDemo","CompleteDemo","ErrorDemo"};
   for(int i=0;i<states.Length;i++){string value=states[i];C<Button>(buttons[i]).Click+=(s,e)=>{Stage(value);if(value=="installing")Progress(72,"正在写入应用文件…（预览）");};}
   win.Loaded+=(s,e)=>{RefreshSpace();Animate();if(Argument("--smoke-ui")!=null) Smoke(Argument("--smoke-ui"));};
   Stage("welcome");app.Run(win);return 0;
  }catch(Exception error){MessageBox.Show(error.Message,"安装向导未能启动",MessageBoxButton.OK,MessageBoxImage.Error);return 1;}
  finally {if(mutex!=null){mutex.ReleaseMutex();mutex.Dispose();}Cleanup();}
 }
 static void ShowNotice(string text){C<TextBlock>("Notice").Text=text;C<TextBlock>("Notice").Visibility=Visibility.Visible;}
 static void Stage(string state) {
  foreach(string name in new[]{"WelcomeControls","InstallingControls","CompleteControls","ErrorControls"})C<StackPanel>(name).Visibility=Visibility.Collapsed;
  C<StackPanel>(state=="welcome"?"WelcomeControls":state=="installing"?"InstallingControls":state=="complete"?"CompleteControls":"ErrorControls").Visibility=Visibility.Visible;
  C<StackPanel>("WelcomeBrand").Visibility=state=="welcome"?Visibility.Visible:Visibility.Collapsed;
  C<TextBlock>("Phase").Visibility=state=="welcome"?Visibility.Collapsed:Visibility.Visible;
  C<Border>("SuccessSymbol").Visibility=state=="complete"?Visibility.Visible:Visibility.Collapsed;
  C<TextBlock>("Heading").Text=state=="welcome"?"让陪伴住进你的桌面":state=="installing"?"正在为你\n布置新伙伴":state=="complete"?"准备好，一起出发":"还差一步，\n我们再试一次";
  C<TextBlock>("Phase").Text=state=="installing"?"正在安装":state=="complete"?"安装完成":"需要再试一次";
  C<TextBlock>("Description").Text=state=="welcome"?"接单时帮你留意风险，\n忙碌时陪你稳稳向前。":state=="installing"?"小金正在赶来，\n很快就能和你一起接单。":state=="complete"?"工单风险桌宠已成功安装，\n现在就开启专属的桌面陪伴吧！":"这次安装没有完成，\n请检查安装位置和文件权限。";
  C<TextBlock>("Heading").FontSize=state=="complete"?28:30;
  C<TextBlock>("Heading").TextAlignment=C<TextBlock>("Description").TextAlignment=state=="complete"?TextAlignment.Center:TextAlignment.Left;
  C<Button>("Close").IsEnabled=state!="installing";
  C<TextBlock>("Notice").Visibility=Visibility.Collapsed;
  if(state=="installing"){C<ProgressBar>("Progress").IsIndeterminate=true;C<TextBlock>("Percent").Text="安装中";}
  if(state=="error"&&preview)C<TextBlock>("ErrorText").Text="示例：目录无法写入，请更换安装位置后重试。";
  if(state=="complete"&&SystemParameters.ClientAreaAnimation){var animation=new DoubleAnimation(0,1,TimeSpan.FromMilliseconds(450));C<Border>("SuccessSymbol").BeginAnimation(UIElement.OpacityProperty,animation);}
 }
 static bool ValidPath(string value) {
  if(String.IsNullOrWhiteSpace(value)||value.Length>180||!System.Text.RegularExpressions.Regex.IsMatch(value,@"^[a-zA-Z]:[\\/]"))return false;
  if(value.IndexOfAny(new[]{'"','<','>','|','?','*'})>=0||value.Any(c=>c<32)||value.Substring(2).Contains(":"))return false;
  if(value.Substring(3).Split('\\','/').Any(part=>part!="."&&part!=".."&&(part.EndsWith(".")||part.EndsWith(" "))))return false;
  string normalized=Path.GetFullPath(value);if(normalized==Path.GetPathRoot(normalized))return false;
  return !normalized.Substring(3).Split('\\','/').Any(part=>part.EndsWith(".")||part.EndsWith(" ")||System.Text.RegularExpressions.Regex.IsMatch(part,@"^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)",System.Text.RegularExpressions.RegexOptions.IgnoreCase));
 }
 static void RefreshSpace(){try{string value=C<TextBox>("InstallPath").Text.Trim();if(!ValidPath(value))throw new IOException();var drive=new DriveInfo(Path.GetPathRoot(value));C<TextBlock>("DiskSpace").Text="可用空间："+(drive.AvailableFreeSpace/1073741824.0).ToString("F1")+" GB";}catch{C<TextBlock>("DiskSpace").Text="无法读取磁盘";}}
 static void Browse(){using(var picker=new System.Windows.Forms.FolderBrowserDialog()){picker.Description="选择安装位置（自动创建桌宠文件夹）";picker.ShowNewFolderButton=true;if(picker.ShowDialog()==System.Windows.Forms.DialogResult.OK)C<TextBox>("InstallPath").Text=Path.Combine(picker.SelectedPath,"工单风险桌宠");}}
 static void Progress(int percent,string text){C<ProgressBar>("Progress").IsIndeterminate=percent<0;if(percent>=0)C<ProgressBar>("Progress").Value=percent;C<TextBlock>("Percent").Text=percent<0?"安装中":percent+"%";C<TextBlock>("ProgressMessage").Text=text;}
 static string Extract(){if(tempFolder==null){tempFolder=Path.Combine(Path.GetTempPath(),"RiskPetSetup-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(tempFolder);}string file=Path.Combine(tempFolder,"RiskPet-install.exe");if(!File.Exists(file)){using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))using(var output=File.Create(file)){input.CopyTo(output);}}return file;}
 static void Install(){
  if(C<CheckBox>("Accept").IsChecked!=true){ShowNotice("请先阅读并同意使用说明与隐私说明。");return;}
  if(preview){Stage("installing");return;}if(busy)return;
  string target=C<TextBox>("InstallPath").Text.Trim();
  try{if(!ValidPath(target))throw new IOException("请填写完整且有效的安装文件夹。");target=Path.GetFullPath(target);if(new DriveInfo(Path.GetPathRoot(target)).AvailableFreeSpace<required)throw new IOException("所选磁盘空间不足，请更换安装位置。");var tempDrive=new DriveInfo(Path.GetPathRoot(Path.GetTempPath()));if(tempDrive.AvailableFreeSpace<required*2)throw new IOException("系统临时目录所在磁盘空间不足，请释放空间后重试。");}
  catch(Exception error){ShowNotice(error.Message);return;}
  busy=true;Stage("installing");Progress(-1,"正在准备安装文件…");
  var worker=new BackgroundWorker{WorkerReportsProgress=true};
  worker.ProgressChanged+=(s,e)=>Progress(e.ProgressPercentage,Convert.ToString(e.UserState));
  worker.DoWork+=(s,e)=>{
   string payload=Extract();worker.ReportProgress(-1,"正在解压并写入文件…");
   var start=new ProcessStartInfo(payload,"/S /currentuser /riskpet-headless /D="+target){UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden};
   using(var process=Process.Start(start)){process.WaitForExit();if(process.ExitCode!=0)throw new IOException("安装未完成（代码 "+process.ExitCode+"），请检查目录权限。");}
   long done=0,total=Convert.ToInt64(manifest["totalBytes"]);
   foreach(object item in (System.Collections.IEnumerable)manifest["files"]){var record=(Dictionary<string,object>)item;var file=new FileInfo(Path.Combine(target,Convert.ToString(record["path"]).Replace('/',Path.DirectorySeparatorChar)));long size=Convert.ToInt64(record["size"]);if(!file.Exists||file.Length!=size)throw new IOException("安装文件校验失败，请重试。");done+=size;worker.ReportProgress((int)(done*100/total),"正在校验安装文件…");}
   installed=Path.Combine(target,"RiskPet.exe");
  };
  worker.RunWorkerCompleted+=(s,e)=>{busy=false;if(e.Error!=null){Stage("error");C<TextBlock>("ErrorText").Text=e.Error.Message;}else{Stage("complete");}Cleanup();};worker.RunWorkerAsync();
 }
 static void Finish(bool launch){if(preview){ShowNotice("这是动画预览，正式安装后会按所选选项完成。");return;}if(installed==null){ShowNotice("请先完成安装。");return;}try{using(var key=Registry.CurrentUser.CreateSubKey(RunKey)){if(C<CheckBox>("AutoStart").IsChecked==true)key.SetValue("RiskPet","\""+installed+"\"");else key.DeleteValue("RiskPet",false);}if(launch)Process.Start(new ProcessStartInfo(installed){UseShellExecute=true});win.Close();}catch(Exception error){ShowNotice("完成操作失败："+error.Message);}}
 static void Policy(bool privacy){var dialog=new Window{Owner=win,Title=privacy?"隐私说明":"使用说明",Width=540,Height=440,WindowStartupLocation=WindowStartupLocation.CenterOwner,Background=new SolidColorBrush(Color.FromRgb(15,57,110)),Foreground=Brushes.White};var text=new TextBlock{Text=privacy?"本地规则在电脑上处理。设置、养成与自定义规则保存在当前 Windows 用户目录。\n\n接口模式会向你配置的地址发送选定工单文字与风险规则，密钥使用系统加密存储。网页访问权限由浏览器单独管理。\n\n语音仅播报固定提示语。安装向导读取所选磁盘剩余空间；开机启动默认关闭，只有勾选并完成安装才设置。":"本工具用于辅助客服查看工单风险线索，所有结果需要人工复核；未命中不代表没有风险。\n\n请按单位要求配置接口并处理工单。安装会创建桌面和开始菜单快捷方式，保留已有设置和养成记录。\n\n完成页可选择立即启动及开机启动。可从 Windows 设置的应用列表卸载。",TextWrapping=TextWrapping.Wrap,FontSize=15,LineHeight=28,Margin=new Thickness(28)};dialog.Content=new ScrollViewer{Content=text};dialog.ShowDialog();}
 static void Animate(){if(!SystemParameters.ClientAreaAnimation)return;int i=0;foreach(string name in new[]{"Star1","Star2","Star3"}){var star=C<System.Windows.Shapes.Ellipse>(name);star.RenderTransform=new TranslateTransform();var move=new DoubleAnimation(0,-30,TimeSpan.FromSeconds(6+i)){AutoReverse=true,RepeatBehavior=RepeatBehavior.Forever,BeginTime=TimeSpan.FromSeconds(i)};star.RenderTransform.BeginAnimation(TranslateTransform.YProperty,move);var fade=new DoubleAnimation(0.1,0.85,TimeSpan.FromSeconds(3+i)){AutoReverse=true,RepeatBehavior=RepeatBehavior.Forever};star.BeginAnimation(UIElement.OpacityProperty,fade);i++;}}
 static void Cleanup(){if(tempFolder==null)return;try{string full=Path.GetFullPath(tempFolder),prefix=Path.Combine(Path.GetTempPath(),"RiskPetSetup-");if(full.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))Directory.Delete(full,true);}catch{}tempFolder=null;}
 static void Smoke(string folder){Directory.CreateDirectory(folder);int index=0;var states=new[]{"welcome","installing","complete","error"};var timer=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(450)};timer.Tick+=(s,e)=>{if(index>0){Capture(Path.Combine(folder,states[index-1]+".png"));}if(index==states.Length){timer.Stop();File.WriteAllText(Path.Combine(folder,"result.json"),"{\"states\":4,\"native\":true,\"preview\":true}");win.Close();return;}Stage(states[index]);if(states[index]=="installing")Progress(72,"正在写入应用文件…（预览）");index++;};timer.Start();}
 static void Capture(string file){win.UpdateLayout();var bitmap=new RenderTargetBitmap((int)win.ActualWidth,(int)win.ActualHeight,96,96,PixelFormats.Pbgra32);bitmap.Render(win);var encoder=new PngBitmapEncoder();encoder.Frames.Add(BitmapFrame.Create(bitmap));using(var output=File.Create(file))encoder.Save(output);}
 static int SelfTest(string folder){try{Directory.CreateDirectory(folder);var paths=new[]{@"D:\Apps With Spaces\工单风险桌宠",@"D:\",@"relative",@"D:\nul",@"D:\Apps.",@"D:\bad:name",@"D:\a\..\"};bool pathsOk=ValidPath(paths[0])&&paths.Skip(1).All(value=>!ValidPath(value));var content=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(System.Text.Encoding.UTF8.GetString(Resource("manifest")));int count=0;long bytes=0;foreach(object item in (System.Collections.IEnumerable)content["files"]){var record=(Dictionary<string,object>)item;bytes+=Convert.ToInt64(record["size"]);count++;}bool manifestOk=count>0&&bytes==Convert.ToInt64(content["totalBytes"]);File.WriteAllText(Path.Combine(folder,"self-test.json"),"{\"pathsValid\":"+pathsOk.ToString().ToLowerInvariant()+",\"manifestValid\":"+manifestOk.ToString().ToLowerInvariant()+",\"files\":"+count+"}");return pathsOk&&manifestOk?0:1;}catch(Exception error){File.WriteAllText(Path.Combine(folder,"error.txt"),error.ToString());return 1;}}
 static int Probe(string folder){Directory.CreateDirectory(folder);string result=Path.Combine(folder,"silent.ini");try{var start=new ProcessStartInfo(Extract(),"/currentuser /riskpet-headless /riskpet-probe="+result){UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden};int visible=0,exit;using(var process=Process.Start(start)){while(!process.WaitForExit(15)){EnumWindows((window,param)=>{uint pid;GetWindowThreadProcessId(window,out pid);if(pid==process.Id&&IsWindowVisible(window))visible++;return true;},IntPtr.Zero);}exit=process.ExitCode;}bool silent=File.Exists(result)&&File.ReadAllText(result).Contains("Silent=1");File.WriteAllText(Path.Combine(folder,"probe.json"),"{\"exit\":"+exit+",\"visibleNativeWindows\":"+visible+",\"silent\":"+silent.ToString().ToLowerInvariant()+"}");return exit==0&&visible==0&&silent?0:1;}catch(Exception error){File.WriteAllText(Path.Combine(folder,"error.txt"),error.ToString());return 1;}finally{Cleanup();}}
}
