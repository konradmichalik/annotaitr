import { Router } from 'express'
import { success, failure } from './http.js'
import { readAgentLanguage, saveAgentLanguage } from './agentLanguage.js'

const PATH = '/api/settings/agent-language'

/** Reads and saves the agent language, the one setting kept on the server so the CLI sees it too. */
export function createAgentLanguageRouter() {
  const router = Router()
  router.get(PATH, (_req, res) => {
    res.json(success(readAgentLanguage()))
  })

  router.put(PATH, (req, res) => {
    if (readAgentLanguage().locked) {
      return res.status(409).json(failure('ANNOTAITR_LANGUAGE sets the agent language, unset it to change it here'))
    }
    try {
      const result = saveAgentLanguage(req.body?.language)
      if (result.error) { return res.status(400).json(failure(result.error)) }
      res.json(success({ language: result.language, locked: false }))
    } catch (error) {
      res.status(500).json(failure(`Could not save the agent language: ${error.message}`))
    }
  })
  return router
}
