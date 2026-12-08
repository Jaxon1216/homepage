import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';

function setupPosts(t) {
  const filename = path.resolve('lib/posts.ts');
  const loaded = new Module(filename);
  loaded.paths = [path.resolve('node_modules')];
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-posts-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = path.join(root, 'content/posts');
  fs.mkdirSync(directory, { recursive: true });
  t.mock.method(process, 'cwd', () => root);
  loaded._compile(compiled, filename);

  function writePost(status) {
    const state = status === undefined ? '' : `status: ${status}\n`;
    fs.writeFileSync(path.join(directory, 'example.md'), `---\n${state}tags: [agent]\n---\nExample body\n`);
  }
  return { ...loaded.exports, writePost, directory };
}

test('文章发布和撤回时，列表、标签与详情一起切换', (t) => {
  const { writePost, getAllPosts, getAllTags, getPostBySlug } = setupPosts(t);

  function assertHidden() {
    assert.deepEqual(getAllPosts(), []);
    assert.deepEqual(getAllTags(), []);
    assert.equal(getPostBySlug('example'), null);
  }

  writePost();
  assertHidden();
  writePost('draft');
  assertHidden();
  writePost('published');
  assert.deepEqual(getAllPosts().map((post) => post.slug), ['example']);
  assert.deepEqual(getAllTags(), ['agent']);
  assert.equal(getPostBySlug('example').content.trim(), 'Example body');
  writePost('draft');
  assertHidden();
});

test('拼写错误的状态在列表与详情读取时均报错', (t) => {
  const { writePost, getAllPosts, getPostBySlug } = setupPosts(t);
  writePost('publised');
  assert.throws(() => getAllPosts(), /publised/);
  assert.throws(() => getPostBySlug('example'), /publised/);
});

test('静态路由只为已发布的仓库文章生成页面，即使后台启用了数据库', async (t) => {
  const routeFile = path.resolve('app/blog/[slug]/page.tsx');
  const source = fs.readFileSync(routeFile, 'utf8');
  const repository = setupPosts(t);
  const route = new Module(routeFile);
  route.paths = [path.join(path.dirname(routeFile), '../../../node_modules')];
  const requireModule = route.require.bind(route);
  route.require = name => {
    if (name === '@/lib/posts') return repository;
    if (name === 'react/jsx-runtime') return requireModule(name);
    return {}; // Metadata and static parameter generation only use the repository reader.
  };
  const previousFlag = process.env.CMS_ENABLED;
  process.env.CMS_ENABLED = 'true';
  t.after(() => {
    if (previousFlag === undefined) delete process.env.CMS_ENABLED;
    else process.env.CMS_ENABLED = previousFlag;
  });
  route._compile(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, routeFile);
  assert.equal(route.exports.dynamicParams, false);
  repository.writePost('draft');
  assert.deepEqual(await route.exports.generateStaticParams(), []);
  repository.writePost('published');
  assert.deepEqual(await route.exports.generateStaticParams(), [{ slug: 'example' }]);
  const meta = await route.exports.generateMetadata({ params: Promise.resolve({ slug: 'example' }) });
  assert.equal(meta.title, 'example');
});

test('公开文章读取拒绝路径分隔符', (t) => {
  const { getPostBySlug, directory } = setupPosts(t);
  const body = '---\nstatus: published\ntags: [agent]\n---\nPrivate test fixture';
  fs.writeFileSync(path.join(directory, '../example.md'), body);
  fs.mkdirSync(path.join(directory, 'nested'));
  fs.writeFileSync(path.join(directory, 'nested/post.md'), body);
  assert.equal(getPostBySlug('../example'), null);
  assert.equal(getPostBySlug('nested/post'), null);
});
