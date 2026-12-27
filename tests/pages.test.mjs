import test from 'node:test';
import assert from 'node:assert/strict';
import {pages,words} from '../plugins/contexture/skills/contexture-maintain/scripts/pages.mjs';

// Inline source trees read through the snapshot reader; nothing touches the disk.
const read=(tree,options={})=>pages('/unused',Object.keys(tree).map(path=>({path,layer:/tests?\//.test(path)?'tests':'frontend'})),
  {...options,bytes:p=>tree[p]===undefined?undefined:Buffer.from(tree[p])});
const routes=list=>list.map(p=>p.route);
const at=(list,route)=>list.find(p=>p.route===route);

const mvc={
  'app/Program.cs':`app.MapControllerRoute(name: "tenant-admin", pattern: "{tenantSlug}/Administration/{controller=Home}/{action=Index}/{id?}", defaults: new { area = "Administration" });
app.MapControllerRoute("default", "{controller=Home}/{action=Index}/{id?}");`,
  'app/tests/RouteTests.cs':'app.MapControllerRoute("test", "only-in-tests/{controller}/{action}");',
  'app/Features/Customers/CustomersController.cs':`namespace Demo.Customers;
[Area("Administration")]
public partial class CustomersController : Controller
{
    public IActionResult Index() => View("~/Features/Customers/Views/Index.cshtml");
    [HttpPost] public IActionResult Delete(int id) => Json(new { ok = true });
    public IActionResult Lookup(string q) => Json(new { q });
}`,
  'app/Features/Customers/Details/CustomersController.Details.cs':`namespace Demo.Customers;
public partial class CustomersController(IAirService airService)
{
    private const string DetailsView = "~/Features/Customers/Details/Views/Details.cshtml";
    // A comment: View("~/Nope.cshtml")
    public IActionResult Details(int id)
    {
        var view = Request.Query["view"];
        try { return View(DetailsView, id); }
        catch (Exception) { return View("~/Features/Customers/Views/Missing.cshtml"); }
    }
    [HttpPost] public IActionResult Details(DetailsForm form) => View(DetailsView, form);
    [HttpGet] public IActionResult DetailsTab(int id, string view) => PartialView("~/Features/Customers/Details/Views/_Tab.cshtml", Load(view));
    public IActionResult CreateNewCustomer() => View(DetailsView, 0);
    private string Load(string view)
    {
        switch (view)
        {
            case "profile":
                return "profile";
            case "air-testing":
                return Air();
        }
        return "";
    }
    private string Air() => airService.Read();
}`,
  'app/Features/Air/IAirService.cs':'namespace Demo.Air;\npublic interface IAirService { string Read(); }',
  'app/Features/Air/AirService.cs':'namespace Demo.Air;\npublic sealed class AirService : IAirService { public string Read() => ""; }',
  'app/Features/Customers/Views/Index.cshtml':'@{ ViewData["Title"] = "Customer Central"; }\n<h1>Customers</h1>\n<p>Every customer account, with its contacts and equipment.</p>\n<a href="?tab=active" class="nav-link">Active</a>',
  'app/Features/Customers/Details/Views/Details.cshtml':`@model int
<h1>@Model</h1>
<nav class="nav nav-tabs">
  <button class="nav-link" type="button" data-customer-view="profile">Profile</button>
  <button class="nav-link" type="button" data-customer-view="air-testing">Air Testing @await Html.PartialAsync("_Badge", 3)</button>
</nav>
<div data-url="/Customers/DetailsTab/@Model"></div>
<partial name="_Header" />
<script src="~/Features/Customers/Details/JS/details.js"></script>`,
  'app/Features/Customers/Details/Views/_Tab.cshtml':`@switch (Model)
{
    case "profile":
        @await Html.PartialAsync("~/Features/Customers/Details/Views/_Profile.cshtml")
        break;
    case "air-testing":
        @await Html.PartialAsync("~/Features/Customers/Details/Views/_AirTesting.cshtml")
        break;
}`,
  'app/Features/Customers/Details/Views/_Profile.cshtml':'<p>Profile</p>',
  'app/Features/Customers/Details/Views/_AirTesting.cshtml':'<p>Air</p>',
  'app/Features/Customers/Details/Views/_Header.cshtml':'<header>Customer</header>',
  'app/Features/Customers/Details/JS/details.js':'new URL(location.href).searchParams.get("view");',
  'app/Views/Shared/_Badge.cshtml':'<span>@Model</span>',
  'app/Views/Shared/_Layout.cshtml':'<html>@RenderBody()</html>',
  'app/Views/_ViewStart.cshtml':'@{ Layout = "_Layout"; }',
  'app/Views/Reports/Index.cshtml':'<h1>Reports</h1>',
  'app/Views/Reports/Orphan.cshtml':'<h1>Orphan</h1>',
  'app/Controllers/ReportsController.cs':'public class ReportsController : Controller { public IActionResult Index() => View(); }',
  'app/Features/Checks/Routes.cs':'public static class Routes { public const string Workspace = "{state:alpha:length(2)}/{organization}"; public const string Checks = "checks"; }',
  'app/Features/Checks/ChecksController.cs':`[Route(Routes.Workspace)]
public sealed class ChecksController(Db db) : ChecksBase(db)
{
    private const string Views = "~/Features/Checks/Views/";
    [HttpGet(Routes.Checks)] public IActionResult Index() => View(Views + "Index.cshtml");
    [HttpGet("checks/{id:guid?}")] public IActionResult Show(Guid? id) => View(Views + "Show.cshtml");
    [HttpPost("checks")] public IActionResult Save() => View(Views + "Index.cshtml");
    [HttpGet("checks/named")] public IActionResult Named(string name) => View(name);
    [HttpGet("checks/new")] public IActionResult New() => View(Views + "New.cshtml");
}
public abstract class ChecksBase(Db db) : Controller
{
    [HttpGet("checks/history"), HttpGet("history")] public IActionResult History() => View("~/Features/Checks/Views/History.cshtml");
}`,
  'app/Features/Checks/Views/Index.cshtml':'<title>Checks</title>',
  'app/Features/Checks/Views/Show.cshtml':'<h1>Check</h1>',
  'app/Features/Checks/Views/History.cshtml':'<h1>Check history</h1>',
  'app/Features/Checks/Views/New.cshtml':'<h1>New</h1>',
  'app/Pages/Orders/Index.cshtml':'@page\n<h1>Orders</h1>',
  'app/Pages/Orders/Edit.cshtml':'@page "{id:int}"\n<h1>Edit order</h1>',
  'app/old/app/Features/Checks/Views/Index.cshtml':'<title>Old</title>',
  'app/old/app/Features/Checks/Views/Show.cshtml':'<h1>Old</h1>',
  'app/old/app/Features/Checks/ChecksController.cs':'[Route("old")] public class ChecksController : Controller { [HttpGet("x")] public IActionResult X() => View("~/Features/Checks/Views/Show.cshtml"); }',
};

test('MVC conventional routes, areas, partial classes and optional ids', () => {
  const list=read(mvc);
  assert.deepEqual(routes(list).filter(r=>!r.includes('?view=')),[
    '/:state/:organization/checks','/:state/:organization/checks/:id?','/:state/:organization/checks/history',
    '/:state/:organization/checks/new','/:state/:organization/history','/:tenantSlug/Administration/Customers',
    '/:tenantSlug/Administration/Customers/CreateNewCustomer','/:tenantSlug/Administration/Customers/Details/:id?',
    '/Orders','/Orders/Edit/:id','/Reports']);
  const details=at(list,'/:tenantSlug/Administration/Customers/Details/:id?');
  assert.equal(details.title,'Customer details');
  assert.equal(details.template,'app/Features/Customers/Details/Views/Details.cshtml');
  assert.equal(details.view,null);
  for(const path of ['app/Features/Customers/Details/JS/details.js',
    'app/Features/Customers/Details/Views/_Tab.cshtml','app/Features/Customers/Details/Views/_Header.cshtml'])assert.ok(details.primary.includes(path),path);
  assert.ok(!details.files.includes('app/Features/Customers/CustomersController.cs'),'only the file holding the action is its handler');
  const code='app/Features/Customers/Details/CustomersController.Details.cs';
  assert.ok(details.files.includes(code)&&!details.primary.includes(code),'a handler file with spans stays out of primary');
  assert.deepEqual(details.handler,[{path:code,start:5,end:11},{path:code,start:13,end:13}],'the action with the comment above it, and its tab loader');
  assert.equal(at(list,'/:tenantSlug/Administration/Customers').description,'Every customer account, with its contacts and equipment.');
  assert.equal(details.description,'');
  assert.equal(at(list,'/:tenantSlug/Administration/Customers').title,'Customer Central');
  assert.equal(at(list,'/Reports').layout,'app/Views/Shared/_Layout.cshtml');
  assert.ok(!routes(list).some(r=>/Delete|Lookup|DetailsTab|only-in-tests|old/.test(r)),'posts, JSON, partials, test routes and copies are not pages');
});

test('a page that borrows another page\'s template takes neither its partials nor its tabs', () => {
  const list=read(mvc);
  const create=at(list,'/:tenantSlug/Administration/Customers/CreateNewCustomer');
  assert.deepEqual(create.primary,[]);
  assert.deepEqual(create.files,['app/Features/Customers/Details/CustomersController.Details.cs','app/Features/Customers/Details/Views/Details.cshtml']);
  assert.ok(!routes(list).some(r=>r.startsWith('/:tenantSlug/Administration/Customers/CreateNewCustomer?')));
});

test('titles say what a generic page is about and keep the app\'s initialisms', () => {
  assert.equal(at(read(mvc),'/:state/:organization/checks/new').title,'New check');
  assert.equal(words('PpePlace',new Set(['PPE'])),'PPE place');
  assert.equal(words('ClutchAIExtender'),'Clutch AI extender');
});

test('attribute routes resolve constants, base controllers and constraints', () => {
  const list=read(mvc);
  assert.equal(at(list,'/:state/:organization/checks').title,'Checks');
  assert.equal(at(list,'/:state/:organization/checks/history').template,'app/Features/Checks/Views/History.cshtml');
  assert.equal(at(list,'/:state/:organization/checks/:id?').template,'app/Features/Checks/Views/Show.cshtml');
  assert.deepEqual(list.unresolved.find(u=>u.action==='Checks.Named'),
    {handler:'app/Features/Checks/ChecksController.cs',action:'Checks.Named',reason:'view name is not a constant'});
  assert.ok(list.unresolved.some(u=>u.template==='app/Views/Reports/Orphan.cshtml'&&u.reason==='no route renders this view'));
});

test('tabs come from the query the page reads and its literal tab controls', () => {
  const list=read(mvc);
  const air=at(list,'/:tenantSlug/Administration/Customers/Details/:id??view=air-testing');
  assert.deepEqual(air.view,{name:'view',value:'air-testing'});
  assert.equal(air.title,'Air Testing');
  assert.equal(air.template,'app/Features/Customers/Details/Views/_AirTesting.cshtml');
  assert.deepEqual(air.primary,['app/Features/Customers/Details/Views/_AirTesting.cshtml']);
  assert.ok(!air.files.includes('app/Features/Customers/Details/Views/_Profile.cshtml'),'a tab keeps only its own files');
  const code='app/Features/Customers/Details/CustomersController.Details.cs';
  assert.deepEqual(air.handler,[{path:code,start:21,end:22},{path:code,start:26,end:26}],'its switch case and the helper that case calls');
  assert.deepEqual(air.calls,['app/Features/Air/AirService.cs'],'an injected interface counts as its only implementation');
  assert.equal(at(list,'/:tenantSlug/Administration/Customers/Details/:id??view=profile').title,'Profile');
  assert.ok(!routes(list).some(r=>r.includes('?tab=')),'one literal value alone is not a tab set');
});

test('the result is sorted and repeatable, and roots limit the pages', () => {
  assert.deepEqual(read(mvc),read(mvc));
  const list=read(mvc);
  assert.deepEqual(routes(list),[...routes(list)].sort());
  assert.deepEqual(routes(read(mvc,{roots:['app/Pages']})),['/Orders','/Orders/Edit/:id']);
});

test('React Router route objects and elements', () => {
  const list=read({
    'web/src/main.jsx':`import Layout from './Layout.jsx';
import Home from './pages/Home.jsx';
import {Order} from './pages/Order.jsx';
const About = lazy(() => import('./pages/About.jsx'));
const router = createBrowserRouter([
  { path: '/', element: <Layout />, children: [
    { index: true, element: <Home /> },
    { path: 'orders/:id', element: <Order /> },
    { path: '*', element: <Home /> },
  ]},
]);
export const extra = <Routes><Route path="/about" element={<About />} /></Routes>;`,
    'web/src/Layout.jsx':'export default function Layout(){return <Outlet/>}',
    'web/src/pages/Home.jsx':"import Card from '../Card.jsx';\nexport default function Home(){return <h1>Welcome home</h1>}",
    'web/src/Card.jsx':'export default function Card(){return null}',
    'web/src/pages/Order.jsx':`export function Order(){const [p]=useSearchParams();const tab=p.get('tab');
return <><a className="tab" href="?tab=lines">Lines</a><a className="tab" href="?tab=notes">Notes</a></>}`,
    'web/src/pages/About.jsx':'export default function About(){return <h1>About us</h1>}',
  });
  assert.deepEqual(routes(list),['/','/about','/orders/:id','/orders/:id?tab=lines','/orders/:id?tab=notes']);
  const home=at(list,'/');
  assert.equal(home.title,'Welcome home');
  assert.equal(home.layout,'web/src/Layout.jsx');
  assert.deepEqual(home.primary,['web/src/Card.jsx','web/src/pages/Home.jsx']);
  assert.equal(at(list,'/orders/:id?tab=notes').title,'Notes');
});

test('Next.js app router, Express and static HTML', () => {
  const next=read({
    'site/app/layout.tsx':'export default function L({children}){return children}',
    'site/app/page.tsx':"export const metadata = { title: 'Start' };\nexport default function P(){return null}",
    'site/app/(shop)/products/[id]/page.tsx':'export default function P(){return <h1>Product</h1>}',
    'site/app/_drafts/page.tsx':'export default function P(){return null}',
  });
  assert.deepEqual(next.map(p=>[p.route,p.title,p.layout]),[['/','Start','site/app/layout.tsx'],['/products/:id','Product','site/app/layout.tsx']]);
  const node=read({
    'srv/server.js':"app.get('/report', (req, res) => res.sendFile(path.join(__dirname, 'views/report.html')));\napp.post('/report', (req, res) => res.json({}));",
    'srv/views/report.html':'<!doctype html><html><title>Report</title></html>',
    'srv/public/help/index.html':'<!doctype html><html><h1>Help</h1></html>',
    'srv/ui/fragment.html':'<h1>Fragment</h1>',
  });
  assert.deepEqual(node.map(p=>[p.route,p.title,p.template]),[['/help','Help','srv/public/help/index.html'],['/report','Report','srv/views/report.html']]);
  assert.deepEqual(node.unresolved,[{template:'srv/ui/fragment.html',reason:'HTML fragment with no route in the product source'}]);
});

// What a browser can meet: actions of every kind, named controls, scripts, output and page links.
const actionsOf=list=>list.surface.actions.map(a=>a.methods.join(',')+' '+a.route);
test('surface: actions from attribute and conventional controllers, inheritance, minimal APIs, FastEndpoints and Razor Pages', () => {
  const list=read({...mvc,
    'app/Program.cs':mvc['app/Program.cs']+`
var api = app.MapGroup("/api/{tenantSlug}");
var labels = api.MapGroup("labels").RequireAuthorization();
labels.MapPost("{id:int}/print", Print);
app.MapGroup("/v2").MapGet("/ping", () => "ok");
app.MapMethods("/hooks/{**rest}", new[] { "PUT", "PATCH" }, Hook);
endpoints.MapHub<ChatHub>("/{tenantSlug}/chat/hub");
app.Map("/{tenantSlug}/live/{sessionId:guid}", Live);
var dynamic = app.MapGroup(prefix);
dynamic.MapGet("/never", () => "");
CommandRecord.Map(builder, "Issue");`,
    'app/Features/Labels/LabelEndpointBase.cs':'public abstract class LabelEndpointBase : Endpoint<LabelRequest> { }',
    'app/Features/Labels/PrintLabelEndpoint.cs':`public sealed class PrintLabelEndpoint(ILabels labels) : LabelEndpointBase
{
    private const string Path = "/api/labels/{id}/reprint";
    public override void Configure() { Post(ApiRoutes.For<PrintLabelEndpoint>(Path)); Roles("Admin"); }
}`,
    'app/Pages/Orders/Edit.cshtml.cs':'public class EditModel : PageModel { public void OnGet(int id) {} public IActionResult OnPostSave() => Page(); }',
  });
  const found=actionsOf(list);
  for(const want of [
    // Attribute routes of every verb, with the [Route] prefix of a base controller.
    'GET,POST /:state/:organization/checks','GET /:state/:organization/checks/:id?','GET /:state/:organization/history',
    // Conventional routes of every verb, in the area route.
    'POST /:tenantSlug/Administration/Customers/Delete/:id?','* /:tenantSlug/Administration/Customers/Lookup',
    'GET /:tenantSlug/Administration/Customers/DetailsTab/:id?',
    // Minimal APIs, with literal MapGroup prefixes, chained groups, a verb list and a catch-all.
    'POST /api/:tenantSlug/labels/:id/print','GET /v2/ping','PATCH,PUT /hooks/*','* /:tenantSlug/chat/hub','* /:tenantSlug/live/:sessionId',
    'POST /api/labels/:id/reprint','GET,POST /Orders/Edit/:id'])assert.ok(found.includes(want),want+' in\n'+found.join('\n'));
  assert.ok(!found.some(a=>/never|Issue|only-in-tests|old/.test(a)),'a MapGroup prefix that is not a constant, a non-route Map, tests and copies add nothing');
  const save=list.surface.actions.find(a=>a.route==='/:state/:organization/checks');
  // A GET and a POST of one address in one file are one action.
  assert.deepEqual(save,{route:'/:state/:organization/checks',methods:['GET','POST'],path:'app/Features/Checks/ChecksController.cs'});
  assert.deepEqual(actionsOf(list),[...actionsOf(list)].sort((a,b)=>{const x=a.split(' ')[1],y=b.split(' ')[1];return x<y?-1:x>y?1:0}),'sorted by route');
  assert.ok(found.includes('* /Reports')&&found.includes('GET /Orders'),'an action without a verb takes any');
});

test('surface: Express routers under their mount and Next.js route handlers', () => {
  const list=read({
    'srv/server.js':"const express = require('express');\nconst labels = require('./labels');\napp.use('/api/labels', labels);\napp.get('/health', (req, res) => res.send('ok'));\ncache.get('/not-a-route');",
    'srv/labels.js':"const router = express.Router();\nrouter.post('/:id/print', print);\nrouter.route('/:id').get(read).delete(remove);\nmodule.exports = router;",
    'site/app/layout.tsx':'export default function L({children}){return children}',
    'site/app/api/orders/[id]/route.ts':'export async function GET() {}\nexport const DELETE = () => {};',
    'srv/public/help/index.html':'<!doctype html><html><h1>Help</h1></html>',
  });
  // Pages are actions too.
  assert.deepEqual(actionsOf(list),['DELETE,GET /api/labels/:id','POST /api/labels/:id/print','DELETE,GET /api/orders/:id','GET /health','GET /help']);
});

test('surface: named controls, scripts and bundler output', () => {
  const list=read({
    'app/Views/Home/Index.cshtml':`<form id="saveForm" data-ctx-placement="notify-customer"><input asp-for="Customer.Name" />
<input asp-for="Items[i].Qty" /><input id="row-@item.Id" name="rows[@(i)].Note" /><div id="plain"></div><div class="modal fade" id="confirmModal"></div>
<button id="@buttonId">x</button><select name="@@handle"></select>@Html.TextBoxFor(m => m.Customer.Email) @Html.Hidden("ReturnUrl")
<script src="~/js/site.js"></script><script src="~/dist/app.js"></script><script src="~/js/site.min.js"></script><script src="https://cdn.example.org/x.js"></script></html>`,
    'app/wwwroot/js/site.js':"const html = '<button id=\"row-' + id + '-edit\" role=\"button\">'; el.id = 'liveRegion'; import('/js/lazy.js');",
    'app/wwwroot/js/lazy.js':'export {}',
    'app/wwwroot/js/site.test.js':'test()',
    'app/Features/Labels/JS/print.jsx':'export const P = () => <dialog id={`print-${id}`} name="print"><a id={ref} /></dialog>;',
    'app/client/vite.config.js':"export default { build: { outDir: '../wwwroot/cms/' } };",
  });
  const {controls,scripts,outputs}=list.surface;
  assert.deepEqual(controls,['#Customer_Email','#Customer_Name','#Items_*__Qty','#ReturnUrl','#confirmModal','#liveRegion','#print-*','#row-*','#row-*-edit','#saveForm',
    '@@handle','@Customer.Email','@Customer.Name','@Items[*].Qty','@ReturnUrl','@print','@rows[*].Note','ctx:notify-customer']);
  assert.deepEqual(scripts,['js/lazy.js','js/site.js','js/site.min.js']);
  assert.deepEqual(outputs,['/cms/','/dist/']);
});

test('surface: a page links the actions its templates, scripts and layout name', () => {
  const list=read({
    'app/Program.cs':'app.MapControllerRoute("default", "{tenantSlug}/{controller=Home}/{action=Index}/{id?}");',
    'app/Controllers/OrdersController.cs':`public class OrdersController : Controller {
  public IActionResult Index() => View();
  public IActionResult Details(int id) => View();
  [HttpPost] public IActionResult Save() => Json(1);
  [HttpPost] public IActionResult Archive() => Json(1);
  [HttpPost] public IActionResult Purge() => Json(1);
  public IActionResult Lines(int id) => Json(1);
}
[Route("{tenantSlug}/api/labels")] public class LabelsController : ControllerBase {
  [HttpPost("{id:int}/print")] public IActionResult Print(int id) => Ok();
  [HttpGet("{id:int}/preview")] public IActionResult Preview(int id) => Ok();
  [HttpGet("audit")] public IActionResult Audit() => Ok();
}
[Route("{tenantSlug}/session")] public class SessionController : ControllerBase { [HttpPost("ping")] public IActionResult Ping() => Ok(); }`,
    'app/Views/Orders/Index.cshtml':'<form asp-action="Save"></form><a href="/@tenant/Orders/Details/@id">x</a>\n@* /Orders/Purge is gone *@',
    'app/Views/Orders/Details.cshtml':'<div data-url="@Url.Action("Lines")"></div><script src="~/js/details.js"></script>',
    'app/wwwroot/js/details.js':"// fetch('/api/labels/' + id + '/preview') was removed\nconst base = tenant + '/api/labels';\nfetch(base + '/' + id + '/print', {method:'POST'});\nif (/\\/api\\/labels\\/audit/.test(location.pathname)) {}",
    'app/Views/Shared/_Layout.cshtml':'<html>@RenderBody()<script src="~/js/session.js"></script></html>',
    'app/Views/_ViewStart.cshtml':'@{ Layout = "_Layout"; }',
    'app/wwwroot/js/session.js':"setInterval(() => fetch(`/${tenant}/session/ping`, {method:'POST'}), 60000);",
  });
  const pages=list.surface.pages;
  assert.deepEqual(pages['/:tenantSlug/Orders'],{actions:['/:tenantSlug/Orders/Details/:id?','/:tenantSlug/Orders/Save','/:tenantSlug/session/ping']});
  // URL helper, a base kept in a variable, the layout's script; not a comment, not a pattern that tests addresses.
  assert.deepEqual(pages['/:tenantSlug/Orders/Details/:id?'],{actions:['/:tenantSlug/Orders/Lines/:id?','/:tenantSlug/api/labels/:id/print','/:tenantSlug/session/ping']});
});

test('surface: controls behind custom tags, helpers and fixed lookups in code', () => {
  const list=read({
    'app/Views/Home/Index.cshtml':`@using (Html.BeginForm("Save","Home",FormMethod.Post,new { id = "profileForm", novalidate = "novalidate" })) {}
<ui-dialog id="resetDialog" title="Reset"></ui-dialog><ui-dialog-heading>Plain</ui-dialog-heading>
<button data-bs-target="#filterPanel" aria-controls="detailsPanel">Filter</button><div id="plain"></div>
<script src="~/js/site.js"></script></html>`,
    'app/wwwroot/js/site.js':"document.getElementById('lateDialog').showModal(); form.querySelector('[name=\"InQueue\"]:checked'); root.querySelector('#editor .row');",
  });
  assert.deepEqual(list.surface.controls,['#detailsPanel','#editor','#filterPanel','#lateDialog','#profileForm','#resetDialog','@InQueue']);
});

test('MVC defaults written out in an address lead to the same page, and an action that returns another has a page', () => {
  const list=read({
    'app/Program.cs':'app.MapControllerRoute("service", "{tenant}/Service/{controller=Schedule}/{action=Index}/{id?}");\napp.MapControllerRoute("default", "{controller=Home}/{action=Index}/{id?}");',
    'app/Controllers/ScheduleController.cs':`public class ScheduleController : Controller {
  public Task<ActionResult> Index() => Board(false);
  public Task<ActionResult> Overdue() => Board(overdueOnly: true);
  public async Task<ActionResult> Board(bool overdueOnly = false) { return Render(overdueOnly); }
  private ActionResult Render(bool overdue) { return View("~/Views/Schedule/Board.cshtml"); }
  public string Count() => Format(1);
  public string Format(int n) => "";
}
public class OrdersController : Controller { public IActionResult Index() => View(); }`,
    'app/Views/Schedule/Board.cshtml':'<h1>Schedule</h1>','app/Views/Orders/Index.cshtml':'<h1>Orders</h1>',
  });
  assert.deepEqual(routes(list),['/:tenant/Service','/:tenant/Service/Orders','/:tenant/Service/Schedule/Board','/:tenant/Service/Schedule/Overdue']);
  assert.deepEqual(list.surface.aliases,{'/:tenant/Service/Orders/Index':'/:tenant/Service/Orders',
    '/:tenant/Service/Schedule':'/:tenant/Service','/:tenant/Service/Schedule/Index':'/:tenant/Service'});
});

test('surface: a component model names its control, an icon or a label does not', () => {
  const list=read({
    'app/Kit/Models.cs':'public sealed record PillGroup(string Name, string Label);\npublic record FilterPanel(string id, string Title);\npublic record EmptyState(string Icon, string Title);\npublic record Upload(string FileName);',
    'app/Views/Orders/Index.cshtml':`@{ var sheetId = Model.Id + "-filters"; }
@await Html.PartialAsync("_Pills", new PillGroup("order-status", "Status"))
@await Html.PartialAsync("_Panel", new Kit.FilterPanel(sheetId, "Filter orders"))
@await Html.PartialAsync("_Empty", new EmptyState("calendar-clock", "Nothing yet"))
@{ var upload = new Upload("sample-file"); }
<section app-filter-panel="orderFilterPanel" title="Read-only"></section>
@{ var id = $"order-{Model.Key}-note"; }<input id="@id" />`,
  });
  assert.deepEqual(list.surface.controls,['#*-filters','#order-*-note','#order-status','#orderFilterPanel','@*-filters','@order-status','@orderFilterPanel']);
});

test('an action that sometimes shows another page keeps its own view and is not a second page', () => {
  const list=read({
    'app/Program.cs':'app.MapControllerRoute("default", "{controller=Home}/{action=Index}/{id?}");',
    'app/Controllers/OrdersController.cs':`public class OrdersController : Controller {
  public IActionResult Index() { return View("~/Views/Orders/Index.cshtml"); }
  public IActionResult Legacy(int id) { if (id == 0) return Index(); return View("OldOrder"); }
  public IActionResult Download(int id) { if (id == 0) return Index(); return File(bytes, "text/csv"); }
  public IActionResult Data() { var html = Render(new Index()); return Json(html); }
  public IActionResult Panel(bool ajax) { if (!ajax) return Index(); return PartialView("_Panel"); }
}`,
    'app/Views/Orders/Index.cshtml':'<h1>Orders</h1><div data-url="/Orders/Panel"></div>','app/Views/Orders/OldOrder.cshtml':'<h1>Old</h1>','app/Views/Orders/_Panel.cshtml':'<p>Panel</p>',
  });
  assert.deepEqual(routes(list),['/Orders','/Orders/Legacy/:id?']);
  assert.equal(list.find(p=>p.route==='/Orders/Legacy/:id?').template,'app/Views/Orders/OldOrder.cshtml');
});

test('surface: every assigned id is kept, and data values never become controls', () => {
  const list=read({
    'app/Models.cs':'public record PersonRow(string LastName);',
    'app/Views/Orders/Index.cshtml':`@{ var id = "first-item"; }<input id="@id" />@{ id = ""; }
@{ var rowId = "row-value"; }<div data-id="@rowId"></div>
@if (more) { var id = "second-item"; <input id="@id" /> }
@{ var person = new PersonRow("McDonald-Smith"); }`,
  });
  assert.deepEqual(list.surface.controls,['#first-item','#second-item']);
});
