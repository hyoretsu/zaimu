import { relative } from "node:path";
import ts from "typescript";
/** Request plumbing runs for every request; a span per call only adds noise. */
const plumbing = /^src\/shared\/infra\/(elysia|performance)\//;
/** Synchronous iteration helpers: a span per element drowns the trace and says nothing. */
const iteration = new Set([
	"every",
	"filter",
	"find",
	"findIndex",
	"findLast",
	"findLastIndex",
	"flatMap",
	"forEach",
	"map",
	"reduce",
	"reduceRight",
	"some",
	"sort",
	"toSorted",
]);
/** A body with no calls, awaits, yields or loops cannot take time worth a span or hold child spans. */
function hasWork(node: ts.Node): boolean {
	let found = false;
	const walk = (child: ts.Node) => {
		if (found) return;
		if (
			ts.isCallExpression(child) ||
			ts.isNewExpression(child) ||
			ts.isTaggedTemplateExpression(child) ||
			ts.isAwaitExpression(child) ||
			ts.isYieldExpression(child) ||
			ts.isForStatement(child) ||
			ts.isForInStatement(child) ||
			ts.isForOfStatement(child) ||
			ts.isWhileStatement(child) ||
			ts.isDoStatement(child)
		) {
			found = true;
			return;
		}
		// Nested functions get their own decision.
		if (ts.isFunctionLike(child) && child !== node) return;
		ts.forEachChild(child, walk);
	};
	walk(node);
	return found;
}
function isIterationCallback(node: ts.Node) {
	if (!(ts.isArrowFunction(node) || ts.isFunctionExpression(node))) return false;
	if (node.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.AsyncKeyword)) return false;
	const parent = node.parent;
	return (
		ts.isCallExpression(parent) &&
		parent.arguments.includes(node as ts.Expression) &&
		ts.isPropertyAccessExpression(parent.expression) &&
		iteration.has(parent.expression.name.text)
	);
}
export function transform(source: string, filename: string, root: string) {
	const path = relative(root, filename).replaceAll("\\", "/");
	const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
	const helper = ts.factory.createUniqueName("__otelCall");
	const iteratorHelper = ts.factory.createUniqueName("__otelIterator");
	let changed = false;
	const transformer: ts.TransformerFactory<ts.SourceFile> = context => {
		const f = context.factory;
		const visit: ts.Visitor = node => {
			const visited = ts.visitEachChild(node, visit, context);
			if (!(
				ts.isFunctionDeclaration(visited) ||
				ts.isFunctionExpression(visited) ||
				ts.isArrowFunction(visited) ||
				ts.isMethodDeclaration(visited) ||
				ts.isGetAccessor(visited) ||
				ts.isSetAccessor(visited)
			))
				return visited;
			if (
				!visited.body ||
				plumbing.test(path) ||
				isIterationCallback(node) ||
				!hasWork(node) ||
				source.slice(node.getFullStart(), node.getStart(file)).includes("@otel-ignore")
			)
				return visited;
			const position = file.getLineAndCharacterOfPosition(node.getStart(file));
			const label =
				"name" in visited && visited.name
					? visited.name.getText(file)
					: `${position.line + 1}:${position.character + 1}`;
			const name = `${path}:${label}`;
			const asyncModifier = visited.modifiers?.find(
				modifier => modifier.kind === ts.SyntaxKind.AsyncKeyword,
			);
			const body = visited.body;
			const call = f.createCallExpression(helper, undefined, [
				f.createStringLiteral(name),
				f.createStringLiteral(`${path}:${position.line + 1}`),
				f.createArrayLiteralExpression(
					visited.parameters.map(parameter =>
						ts.isIdentifier(parameter.name)
							? f.createIdentifier(parameter.name.text)
							: f.createStringLiteral("[destructured]"),
					),
				),
				f.createArrowFunction(
					asyncModifier ? [f.createModifier(ts.SyntaxKind.AsyncKeyword)] : undefined,
					undefined,
					[],
					undefined,
					f.createToken(ts.SyntaxKind.EqualsGreaterThanToken),
					body,
				),
				asyncModifier ? f.createTrue() : f.createFalse(),
			]);
			changed = true;
			if (ts.isArrowFunction(visited))
				return f.updateArrowFunction(
					visited,
					visited.modifiers,
					visited.typeParameters,
					visited.parameters,
					visited.type,
					visited.equalsGreaterThanToken,
					call,
				);
			const generator = "asteriskToken" in visited && visited.asteriskToken;
			const finish = f.createUniqueName("__otelFinish");
			const failure = f.createUniqueName("__otelError");
			const wrapped =
				generator && ts.isBlock(body)
					? f.createBlock(
							[
								f.createVariableStatement(
									undefined,
									f.createVariableDeclarationList(
										[
											f.createVariableDeclaration(
												finish,
												undefined,
												undefined,
												f.createCallExpression(iteratorHelper, undefined, [
													f.createStringLiteral(name),
													f.createStringLiteral(`${path}:${position.line + 1}`),
												]),
											),
										],
										ts.NodeFlags.Const,
									),
								),
								f.createTryStatement(
									body,
									f.createCatchClause(
										f.createVariableDeclaration(failure),
										f.createBlock(
											[
												f.createExpressionStatement(
													f.createCallExpression(finish, undefined, [
														f.createTrue(),
													]),
												),
												f.createThrowStatement(failure),
											],
											true,
										),
									),
									f.createBlock(
										[
											f.createExpressionStatement(
												f.createCallExpression(finish, undefined, []),
											),
										],
										true,
									),
								),
							],
							true,
						)
					: f.createBlock([f.createReturnStatement(call)], true);
			if (ts.isFunctionDeclaration(visited))
				return f.updateFunctionDeclaration(
					visited,
					visited.modifiers,
					visited.asteriskToken,
					visited.name,
					visited.typeParameters,
					visited.parameters,
					visited.type,
					wrapped,
				);
			if (ts.isFunctionExpression(visited))
				return f.updateFunctionExpression(
					visited,
					visited.modifiers,
					visited.asteriskToken,
					visited.name,
					visited.typeParameters,
					visited.parameters,
					visited.type,
					wrapped,
				);
			if (ts.isMethodDeclaration(visited))
				return f.updateMethodDeclaration(
					visited,
					visited.modifiers,
					visited.asteriskToken,
					visited.name,
					visited.questionToken,
					visited.typeParameters,
					visited.parameters,
					visited.type,
					wrapped,
				);
			if (ts.isGetAccessor(visited))
				return f.updateGetAccessorDeclaration(
					visited,
					visited.modifiers,
					visited.name,
					visited.parameters,
					visited.type,
					wrapped,
				);
			return f.updateSetAccessorDeclaration(
				visited,
				visited.modifiers,
				visited.name,
				visited.parameters,
				wrapped,
			);
		};
		return input => {
			const result = ts.visitNode(input, visit) as ts.SourceFile;
			if (!changed) return result;
			const declaration = f.createImportDeclaration(
				undefined,
				f.createImportClause(
					false,
					undefined,
					f.createNamedImports([
						f.createImportSpecifier(false, f.createIdentifier("functionCall"), helper),
						f.createImportSpecifier(false, f.createIdentifier("startDependency"), iteratorHelper),
					]),
				),
				f.createStringLiteral("@zaimu/observability"),
			);
			return f.updateSourceFile(result, [declaration, ...result.statements]);
		};
	};
	return ts.transpileModule(source, {
		compilerOptions: {
			inlineSourceMap: true,
			inlineSources: true,
			module: ts.ModuleKind.ESNext,
			sourceMap: false,
			target: ts.ScriptTarget.ESNext,
		},
		fileName: filename,
		transformers: { before: [transformer] },
	}).outputText;
}
