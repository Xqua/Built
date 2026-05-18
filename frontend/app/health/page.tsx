import { getNodeInfo } from '@built/client'
import { baseUrl } from '@/lib/sdk'

export default async function HealthPage() {
  let nodeInfo = null
  let error = null
  try {
    const result = await getNodeInfo(baseUrl)
    if (result.error) {
      error = String(result.error)
    } else {
      nodeInfo = result.data
    }
  } catch (e) {
    error = String(e)
  }

  return (
    <div className="p-8 font-mono">
      <h1 className="text-2xl font-bold mb-4">Built — Health</h1>
      {error ? (
        <p className="text-red-500">Backend unreachable: {error}</p>
      ) : (
        <pre className="bg-gray-100 dark:bg-gray-800 p-4 rounded">
          {JSON.stringify(nodeInfo, null, 2)}
        </pre>
      )}
    </div>
  )
}
