import { git } from '@dependencies/roka/git'
import { Dataset, Updates } from '@redpanda-lineage/data/dataset'
import { DataPaths, Paths } from '@redpanda-lineage/data/shared'

/** 
 * Construct a new `../export/redpanda.json` file, calculate updates for all
 * commits in the last week, and git-commit the new dataset to the repo.
 * It is called from other tools, and is also individually callable by running
 * `deno task build` from the root of the _redpanda_lineage_ folder.
 * 
 * The Git CLI is a runtime dependency of this script and it has locking, so
 * we create and pass around a singleton instance of the Git object instead of
 * storing it inside the classes that use it.
 * 
 * @param metrics print the current count of pandas / zoos to the console
 * @param commit also commit the newly built dataset to the repository
 * 
 * For publishing, you want `metrics` true and `paths` false, and for making
 * scripted dataset changes, you want `metrics` false and `paths` true.
 */
export async function buildDataset(metrics: boolean, commit: boolean): Promise<Dataset> {
  const repo = git()
  // Create a JS object from the redpandafinder `.txt` files
  const dataset = new Dataset()
  dataset.build()
  // Determine what changed in the last week of Git commits
  const updates = new Updates()
  await updates.build(repo, dataset.graph)
  // Generate the ouptut JSON file
  await dataset.exportJsonGraph(Paths.output, repo, updates, metrics)
  // Commit the output JSON file to the repository if desired
  if (commit) {
    await repo.index.add(Paths.output)
    const currentCommit = await repo.commit.get("HEAD")
    const shortCommit = (currentCommit && currentCommit.short)
      ? currentCommit.short
      : "HEAD~1"
    const commitMessage = `dataset from ${shortCommit}`
    await repo.commit.create({ all: true, subject: commitMessage })
    console.log(`[build] committed: ${commitMessage}`)
  }
  return dataset
}

/** Get the latest dataset. If it can't be imported, rebuild it first. */
export async function getDataset() {
  const state = await isDatasetFresh()
  if (state == "stale")
    console.log(`[build] graph is stale, so building`)
  else if (state == "error")
    console.log(`[build] problem with existing dataset, so rebuilding`)
  else
    console.log(`[build] imported graph is fresh`)
  const dataset = (state == "fresh")
    ? importDataset()
    : await buildDataset(false, false)
  return dataset
}

/** 
 * Read in an existing version of the `../export/redpanda.json` dataset for
 * doing management tasks with. If the file paths aren't included in each
 * vertex, perform a rebuild task so that the paths are included.
 */
export function importDataset(): Dataset {
  const dataset = new Dataset().importJsonGraph()
  return dataset
}

/** 
 * Technically, every time you build a new dataset, it will give you current
 * data for commits in the last week from the current time. So any time you
 * want a new dataset, it's not unreasonable to make one.
 * 
 * However, for `manage.ts` and other tools that deal with dataset management,
 * we only want to build a new dataset if there were changes to the underlying
 * red panda data since the last commit. So determine if the dataset is _fresh_
 * or represents the current state of the underlying `.txt` files.
 * 
 * If any error happens here, assume the dataset should be rebuilt.
 */
type DatasetState = "error" | "fresh" | "stale"
export async function isDatasetFresh(): Promise<DatasetState> {
  try {
    const repo = git()
    const datasetCommitish = JSON.parse(Deno.readTextFileSync(Paths.output))._commit
    const currentCommit = await repo.commit.get("HEAD")
    const datasetCommit = await repo.commit.get(datasetCommitish)
    const patches = await repo.diff.patch({
      from: datasetCommit, to: currentCommit, path: DataPaths})
    // If any `.txt` files in the patch set, the dataset should be rebuilt 
    const buildNeeded = patches
      .map(change => change.path)
      .some(path => path.endsWith(".txt"))
    if (buildNeeded)
      return "stale"
    else
      return "fresh"
  } catch(_err) {
    return "error"
  } 
}

/** 
 * `deno task` runs this script relative from the root of the
 * `redpanda-lineage` project source code, where `deno.json` is found.
 */
if (import.meta.main) {
  await buildDataset(true, true)
}
