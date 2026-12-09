import {projectUnit, projectionInventory} from "../audit/projection.mjs";
import {suggestedCorrections, describeCorrection} from "../review/amend.mjs";
import {deskNames} from "../review/queue.mjs";
import {inspectPlateNode} from "../press/plate.mjs";

export function unitDossier(workspace, unit) {
  const inspection = workspace.inspection;
  const index = inspection.index;
  const blockers = inspection.blockers(unit);
  const plate = workspace.proof(unit);
  const receipt = workspace.register.entries({unit}).at(-1);
  const eligible = inspection.canUse(unit);
  const continuation = inspection.continuationPlan
    ? inspection.continuationPlan.unitSummary(unit)
    : [];
  return {
    unit,
    label: index.unitLabel(unit),
    edition: inspection.contract.label,
    revision: workspace.revision,
    blockers,
    eligible,
    continuation,
    inventory: eligible ? projectionInventory(projectUnit(inspection, unit)) : null,
    tree: index.branch(unit).map(row => ({
      id: row.node.id,
      kind: row.node.kind,
      level: row.level - index.row(unit).level,
      preview: row.node.text ?? "",
      attributed: Object.entries(row.node.attrs),
      issues: inspection.issuesAt(row.node.id)
    })),
    plate,
    decision: workspace.decision(unit),
    lastReceipt: receipt ? receipt.serial : null
  };
}

export function nodeDossier(workspace, id) {
  const inspection = workspace.inspection;
  const index = inspection.index;
  const row = index.row(id);
  const contract = inspection.contract;
  const family = index.ancestry(id);
  const issues = inspection.issuesAt(id);
  return {
    id,
    unit: row.unit,
    kind: row.node.kind,
    address: family.map(parent => parent.node.id).concat(id),
    parent: row.parentId,
    position: row.slot + 1,
    extent: row.end - row.start,
    fields: row.node.attrs,
    resolved: contract.resolveFields(row.node),
    specification: contract.describe(row.node.kind),
    text: row.node.text,
    continuation: inspection.continuationPlan?.states.has(id)
      ? (() => {
          const state = inspection.continuationPlan.states.get(id);
          return {
            id: state.id,
            linkKey: state.link?.key ?? null,
            target: state.link?.target ?? null,
            valid: state.valid,
            code: state.code,
            start: state.start,
            end: state.end,
            overflow: state.overflow,
            chain: state.segments.map(segment => ({...segment}))
          };
        })()
      : null,
    issues: issues.map(issue => ({
      issue,
      owner: deskNames[issue.desk],
      suggestions: suggestedCorrections(inspection, issue).map(action => ({
        label: describeCorrection(action),
        action
      }))
    })),
    proof: row.unit && workspace.proof(row.unit)
      ? inspectPlateNode(workspace.proof(row.unit), id)
      : null
  };
}

export function editionDossier(workspace, target) {
  const comparison = workspace.compareEdition(target);
  const index = workspace.inspection.index;
  function nameUnits(list) {
    return list.map(id => ({id, title: index.unitLabel(id)}));
  }
  return {
    target,
    restrictions: comparison.contract.changes.filter(item => item.loss),
    expansions: comparison.contract.changes.filter(item => !item.loss),
    gained: nameUnits(comparison.impact.gained),
    lost: nameUnits(comparison.impact.lost),
    retained: nameUnits(comparison.impact.retained),
    introduced: comparison.impact.introduced,
    removed: comparison.impact.removed,
    overview: comparison.next
  };
}
