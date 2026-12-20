import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const skillDir = path.join(root, 'skills', 'jiyun-cang');
const skillPath = path.join(skillDir, 'SKILL.md');

export const inject = ['skills'];

export function apply(ctx) {
  const content = readFileSync(skillPath, 'utf8');
  return ctx.skills.register({
    name: 'jiyun-cang',
    description: '启动、使用和检查本地优先的机电云仓仓库应用：领料申请、审批、发料、入库、库存和备份摘要。',
    whenToUse: '当用户提到机电云仓、仓库材料领用、领料申请、审批中心、发料作业、入库管理、库存台账、报审资料、误传删除，或要求启动/查看这套应用时使用。',
    source: 'bundled',
    path: skillPath,
    resourceBase: { kind: 'directory', path: skillDir },
    invocation: { modelInvocable: true, userInvocable: true },
    content
  });
}
