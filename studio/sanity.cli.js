import {defineCliConfig} from 'sanity/cli'

// projectId와 dataset은 sanity.config.js, 사이트의 sanity-config.js와 같게 적으세요.
export default defineCliConfig({
  api: {
    projectId: 'aecof181',
    dataset: 'production',
  },
})
