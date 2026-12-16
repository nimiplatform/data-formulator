# Data Formulator

Explore a table by asking a question, comparing charts and following up in a Data Thread. Start with the built-in movies dataset, choose the fields you want to compare, then ask how their values differ across groups. Open a previous chart to branch your analysis or assemble a report.

On the web, sign in with Nimi and connect to the PC running Data Formulator. Use the Nimi button at the edge of the window to choose an analysis model. You can import and explore data before choosing one. The web and desktop apps share your Data Formulator model settings. Your PC runs the analysis and saves the results in the workspace.

## Review CSV files from another app

On the desktop, open **CSV quality** and select **Start receiving**. In Nimi Home → Integrations, choose Data Formulator and allow the sending app to send CSV files and request a review. Send one table or compare two UTF-8 files of up to 4 MiB each. The first column is the key. Use a consistent line ending throughout the file.

Checks run locally without a model. The report shows empty fields, repeated keys, uneven rows and up to six example record numbers after the header. Input files are removed after processing and stay out of the analysis workspace. Temporary results are available for up to 15 minutes. Stopping clears the preview and references. Copies already returned to another app stay there.

## Models and data

Select a text model that supports tools in Nimi. To work from a screenshot, select a model that also accepts images. The model receives the question and relevant data samples, chart context or images. A cloud model sends that input to its configured service. Check generated calculations and labels against the source before exporting.

The desktop workspace stores imported tables and saved sessions under `~/Library/Application Support/Data Formulator/workspaces/` on macOS or `%APPDATA%/Data Formulator/workspaces/` on Windows. Each workspace has its own directory. Browser drafts use the current browser profile. Development and installed Desktop profiles are separate. Export a session when moving between profiles. Database and cloud storage connectors can require an account with the source service. Configure these connections on the PC. The Web app connects to your running PC workspace over Nimi's private peer tunnel.

Data Formulator was created by Chenglong Wang, Dan Marshall and contributors at Microsoft Research and is distributed under the MIT license. Report problems at [Data Formulator support](https://github.com/nimiplatform/data-formulator/issues).
