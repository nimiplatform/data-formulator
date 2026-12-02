# Data Formulator

Explore a table by asking a question, comparing charts and following up in a Data Thread. Start with the built-in movies dataset, choose the fields you want to compare, then ask how their values differ across groups. Open a previous chart to branch your analysis or assemble a report.

## Models and data

Select a text model that supports tools in Nimi. To work from a screenshot, select a model that also accepts images. The model receives the question and relevant data samples, chart context or images. A cloud model sends that input to its configured service. Check generated calculations and labels against the source before exporting.

The desktop workspace stores imported tables and saved sessions under `~/Library/Application Support/Data Formulator/workspaces/` on macOS or `%APPDATA%/Data Formulator/workspaces/` on Windows. Each workspace has its own directory. Browser drafts use the current browser profile. Development and installed Desktop profiles are separate. Export a session when moving between profiles. Database and cloud storage connectors can require an account with the source service. Configure these connections on the PC. The Web companion needs the primary PC and Data Formulator running, with the workspace operations allowed in Nimi Home.

Data Formulator was created by Chenglong Wang, Dan Marshall and contributors at Microsoft Research and is distributed under the MIT license. Report problems at [Data Formulator support](https://github.com/nimiplatform/data-formulator/issues).
